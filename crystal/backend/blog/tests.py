from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from blog.admin import BlogForm
from blog.models import Blog


def post(slug, **kw):
    return Blog.objects.create(title=slug.title(), slug=slug, is_published=True,
                               published_at=timezone.now(), **kw)


class ViewCounter(TestCase):
    def test_counts_readers_not_bots_or_drafts(self):
        a = post("a")
        d = Blog.objects.create(title="Draft", slug="d", is_published=False)
        ua = {"HTTP_USER_AGENT": "Mozilla/5.0 Chrome"}
        self.client.get("/api/blog/a/", **ua)
        self.client.get("/api/blog/a/", **ua)
        self.client.get("/api/blog/a/", HTTP_USER_AGENT="Googlebot/2.1")
        self.assertEqual(self.client.get("/api/blog/d/", **ua).status_code, 404)
        a.refresh_from_db(); d.refresh_from_db()
        self.assertEqual((a.views, d.views), (2, 0))


class PopularPosition(TestCase):
    def form(self, instance=None, **data):
        base = {"title": "T", "slug": "t", "author": "Team Crystal", "content": "", "excerpt": ""}
        base.update(data)
        return BlogForm(base, instance=instance)

    def test_api_exposes_position_and_views(self):
        post("a", popular_position=2)
        row = self.client.get("/api/blog/").json()
        row = (row["results"] if isinstance(row, dict) else row)[0]
        self.assertEqual(row["popular_position"], 2)
        self.assertIn("views", row)

    def test_only_four_positions_and_each_taken_once(self):
        post("a", popular_position=1)
        # 5 is not one of the four places
        f = self.form(popular_position="5")
        self.assertFalse(f.is_valid())
        self.assertIn("popular_position", f.errors)
        # 1 is taken -> friendly message, not a crash
        f = self.form(popular_position="1")
        self.assertFalse(f.is_valid())
        self.assertIn("already holds this position", f.errors["popular_position"][0])
        # 2 is free; empty is always fine (many posts can be 'not popular')
        self.assertTrue(self.form(popular_position="2").is_valid())
        self.assertTrue(self.form(popular_position="").is_valid())
        post("b"); post("c")  # two posts with no position: no clash
        self.assertEqual(Blog.objects.filter(popular_position__isnull=True).count(), 2)

    def test_a_post_can_keep_its_own_position_when_edited(self):
        a = post("a", popular_position=3)
        f = self.form(instance=a, title="Renamed", slug="a", popular_position="3")
        self.assertTrue(f.is_valid(), f.errors)

    def test_admin_pages_render(self):
        user = get_user_model().objects.create_superuser("root", "r@example.com", "pw-for-test-only")
        self.client.force_login(user)
        a = post("a", popular_position=1)
        lst = self.client.get(reverse("admin:blog_blog_changelist"))
        self.assertEqual(lst.status_code, 200)
        self.assertContains(lst, "#1")
        edit = self.client.get(reverse("admin:blog_blog_change", args=[a.pk]))
        self.assertEqual(edit.status_code, 200)
        self.assertContains(edit, "Most Popular box")
        self.assertContains(edit, "Position 4")
        self.assertNotContains(edit, "Position 5")
