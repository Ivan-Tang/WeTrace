"""Local question and answer cache. Never store the supplied message array."""
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import threading

CACHE = Path.home() / '.wetrace' / 'analysis.sqlite3'
_lock = threading.Lock()
_active = set()


def open_cache():
    CACHE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(CACHE)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA secure_delete=ON')
    db.execute("""CREATE TABLE IF NOT EXISTS turns (
        id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL,
        question TEXT NOT NULL, answer TEXT NOT NULL, imported INTEGER NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS reports (
        scope TEXT PRIMARY KEY, namespace TEXT NOT NULL,
        fingerprint TEXT NOT NULL, metadata TEXT NOT NULL)""")
    return db


def namespace_id(namespace):
    return hashlib.sha256(json.dumps(namespace).encode()).hexdigest()


def catalog(namespace):
    with closing(open_cache()) as db:
        rows = db.execute("""SELECT r.metadata, r.fingerprint, count(*) AS rounds,
            max(t.id) AS last_id, t.question FROM reports r JOIN turns t ON t.scope=r.scope
            WHERE r.namespace=? GROUP BY r.scope ORDER BY last_id DESC""", (namespace_id(namespace),))
        return [dict(json.loads(row['metadata']), fingerprint=row['fingerprint'],
                     rounds=row['rounds'], question=row['question']) for row in rows]


def index_report(db, key, namespace, body):
    meta = body.get('metadata')
    if not meta:
        return
    fields = ('chat', 'name', 'choice', 'from', 'to', 'period')
    data = {k: meta[k] for k in fields}
    db.execute("INSERT OR IGNORE INTO reports VALUES (?,?,?,?)",
               (key, namespace_id(namespace), body['fingerprint'], json.dumps(data, ensure_ascii=False)))


def history(action, body, namespace, generate):
    fingerprint = body['fingerprint']
    if not isinstance(fingerprint, str) or len(fingerprint) != 64:
        raise ValueError()
    key = hashlib.sha256(json.dumps([namespace, fingerprint]).encode()).hexdigest()
    with _lock:
        if key in _active:
            return 409, '该样本正在分析，请稍后重新读取。'
        _active.add(key)
    try:
        with closing(open_cache()) as db:
            turns = [dict(r) for r in db.execute(
                'SELECT id, question, answer, imported FROM turns WHERE scope=? ORDER BY id', (key,))]
            if action == 'history':
                if turns:
                    with db:
                        index_report(db, key, namespace, body)
                return 200, json.dumps(turns, ensure_ascii=False)
            if body['revision'] != (turns[-1]['id'] if turns else 0):
                return 409, '本机记录已更新，请重新读取后再提交。'
            if action == 'clear':
                with db:
                    db.execute('DELETE FROM reports WHERE scope=?', (key,))
                    db.execute('DELETE FROM turns WHERE scope=?', (key,))
                return 200, '[]'
            question = body['question'].strip()
            if not question or len(question) > 500:
                raise ValueError()
            if action == 'import':
                answer = body['answer'].strip()
                if not answer or turns:
                    raise ValueError()
            elif action == 'analyze':
                sample = {'question': question, 'messages': body['messages']}
                if not sample['messages']:
                    raise ValueError()
                if turns:
                    sample['history'] = [{'question': t['question'], 'answer': t['answer']}
                                         for t in turns[-6:]]
                status, answer = generate(sample)
                if status != 200:
                    return status, answer
            else:
                raise ValueError()
            with db:
                index_report(db, key, namespace, body)
                cursor = db.execute('INSERT INTO turns(scope,question,answer,imported) VALUES(?,?,?,?)',
                                    (key, question, answer, action == 'import'))
            turns.append(dict(id=cursor.lastrowid, question=question, answer=answer, imported=action == 'import'))
            return 200, json.dumps(turns, ensure_ascii=False)
    finally:
        with _lock:
            _active.remove(key)
