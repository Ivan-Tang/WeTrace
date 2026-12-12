import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from analysis_history import catalog, history


class HistoryTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)/'test.sqlite3'
        target = patch('analysis_history.CACHE', self.path)
        target.start()
        self.addCleanup(target.stop)
        self.body = dict(fingerprint='a'*64, revision=0, messages=[[1,'date','我','RAW_PRIVATE']], question='问题')
        self.generate = Mock(return_value=(200, '结果 [1]'))

    def call(self, action, namespace='A'):
        return history(action, self.body, namespace, self.generate)

    def test_import_followup_restore_and_clear(self):
        self.body['answer'] = '旧报告 [1]'
        self.call('import')
        saved = json.loads(self.call('history')[1])
        self.assertEqual(saved[0]['answer'], '旧报告 [1]')
        self.assertEqual(self.call('history', 'B')[1], '[]')
        self.assertEqual(self.call('analyze')[0], 409)
        self.generate.assert_not_called()
        self.body.update(revision=saved[-1]['id'], question='依据？')
        turns = json.loads(self.call('analyze')[1])
        self.assertEqual(self.generate.call_args.args[0]['history'][0]['answer'], '旧报告 [1]')
        self.assertEqual(len(turns), 2)
        self.assertNotIn(b'RAW_PRIVATE', self.path.read_bytes())
        self.body.update(revision=turns[-1]['id'])
        self.call('clear')
        self.assertEqual(self.call('history')[1], '[]')

    def test_catalog_backfill_and_clear(self):
        self.body['answer'] = '旧报告'
        self.call('import')
        self.assertEqual(catalog('A'), [])
        self.body['metadata'] = dict(chat=2, name='小满', choice=5, period='7 月',
                                     **{'from': '', 'to': ''})
        saved = json.loads(self.call('history')[1])
        self.assertEqual(catalog('A')[0]['choice'], 5)
        self.assertEqual(catalog('B'), [])
        self.assertEqual(catalog('A')[0]['rounds'], 1)
        self.generate.assert_not_called()
        self.body.update(revision=saved[-1]['id'], question='后续？')
        saved = json.loads(self.call('analyze')[1])
        self.assertEqual(catalog('A')[0]['question'], '后续？')
        self.assertEqual(catalog('A')[0]['rounds'], 2)
        self.body.update(revision=saved[-1]['id'])
        self.call('clear')
        self.assertEqual(catalog('A'), [])

    def test_failure_and_window(self):
        self.generate.return_value = 502, '失败'
        self.assertEqual(self.call('analyze')[0], 502)
        self.assertEqual(self.call('history')[1], '[]')
        self.generate.return_value = 200, '回答'
        for i in range(8):
            self.body['question'] = str(i)
            self.body['revision'] = json.loads(self.call('analyze')[1])[-1]['id']
        self.assertEqual([t['question'] for t in self.generate.call_args.args[0]['history']], list('123456'))


class ReportTests(unittest.TestCase):
    def test_safe_formatting(self):
        from report_pdf import markup
        result = markup('## 主题\n**正文** [23] <script>alert(1)</script>\n|时间|说明|\n|---|---|\n|今天|<img>|')
        self.assertIn('<h2>主题</h2>', result)
        self.assertIn('<b>正文</b>', result)
        self.assertIn('<i>[23]</i>', result)
        self.assertIn('<table', result)
        self.assertNotIn('<script', result)
        self.assertNotIn('<img', result)
