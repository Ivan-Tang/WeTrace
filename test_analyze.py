import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from analyze import complete


class ApiTests(unittest.TestCase):
    def request(self, response, status=200):
        with patch('analyze.http.client.HTTPSConnection') as client:
            conn = client.return_value
            res = conn.getresponse.return_value
            res.status = status
            res.read.return_value = json.dumps(response).encode()
            sample = {'question': '话题', 'messages': [[1, '2026-01-01', '我', '早安']]}
            result = complete(urlsplit('https://example.com/custom/v1'), 'model', 'test-key', sample)
            method, path, payload, headers = conn.request.call_args.args
            self.assertEqual((method, path), ('POST', '/custom/v1/chat/completions'))
            self.assertEqual(headers['Authorization'], 'Bearer test-key')
            self.assertEqual(json.loads(json.loads(payload)['messages'][1]['content']), sample)
            conn.close.assert_called_once()
            return result

    def test_answer(self):
        response = {'choices': [{'message': {'content': '问候 [1]'}}]}
        self.assertEqual(self.request(response), (200, '问候 [1]'))

    def test_provider_errors_are_private(self):
        for status in (302, 401, 429):
            code, message = self.request({'error': 'test-key'}, status)
            self.assertEqual(code, 502)
            self.assertNotIn('test-key', message)
            self.assertIn(str(status), message)


class CodexTests(unittest.TestCase):
    @patch('analyze.subprocess.run')
    def test_astra(self, run):
        from analyze import codex_complete
        run.return_value.returncode = 0
        run.return_value.stdout = '摘要 [1]\n'
        sample = {'question': '总结这段', 'messages': [[1, '昨天', '我', '虚构内容']]}
        self.assertEqual(codex_complete(sample), (200, '摘要 [1]'))
        args = run.call_args.args[0]
        self.assertEqual(args[args.index('--model')+1], 'gpt-6.3-astra')
        self.assertIn('--ephemeral', args)
        self.assertNotIn('虚构内容', str(args))
        self.assertEqual(json.loads(run.call_args.kwargs['input']), sample)
        run.return_value.returncode = 1
        run.return_value.stderr = '私有诊断'
        code, error = codex_complete(sample)
        self.assertEqual(code, 502)
        self.assertNotIn('私有诊断', error)
