from django.test import TestCase

from .models import WebsiteMessage


class ChatMessageTests(TestCase):
    """The site-wide chat box sends name + phone + question, no email."""
    url = '/api/enquiry/message/'

    def post(self, **extra):
        body = {'kind': 'contact', 'name': 'Asha Mehta', 'phone': '98765 43210',
                'subject': 'Chat enquiry', 'message': 'Bulk order of 50 tawas?',
                'page': '/Cookware'}
        body.update(extra)
        return self.client.post(self.url, body, content_type='application/json')

    def test_phone_only_message_is_stored(self):
        r = self.post()
        self.assertEqual(r.status_code, 201, r.content)
        m = WebsiteMessage.objects.get()
        self.assertEqual((m.email, m.phone, m.source_page), ('', '98765 43210', '/Cookware'))

    def test_needs_phone_or_email(self):
        r = self.post(phone='')
        self.assertEqual(r.status_code, 400)
        self.assertIn('phone', r.json())

    def test_email_only_still_works(self):
        r = self.post(phone='', email='a@example.com', subject='Question')
        self.assertEqual(r.status_code, 201, r.content)

    def test_quote_still_requires_email(self):
        r = self.post(kind='quote')
        self.assertEqual(r.status_code, 400)
        self.assertIn('email', r.json())

    def test_bad_email_rejected(self):
        self.assertEqual(self.post(email='nope').status_code, 400)

    def test_chat_phone_must_be_ten_digits(self):
        for bad in ('12345', '5876543210', '9999999999', '98765432100', '98765 4321'):
            r = self.post(phone=bad)
            self.assertEqual(r.status_code, 400, bad)
            self.assertIn('phone', r.json())
        for good in ('9876543210', '+91 98765 43210', '098765 43210'):
            self.assertEqual(self.post(phone=good).status_code, 201, good)
