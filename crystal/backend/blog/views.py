from rest_framework import generics
from rest_framework.views import APIView
from rest_framework.response import Response
from django.db.models import F
from django.shortcuts import get_object_or_404
from .models import Blog
from .serializers import BlogListSerializer, BlogDetailSerializer


class BlogListView(generics.ListAPIView):
    serializer_class = BlogListSerializer

    def get_queryset(self):
        return Blog.objects.filter(is_published=True).select_related('category')


class BlogDetailView(APIView):
    def get(self, request, slug):
        blog = get_object_or_404(Blog.objects.select_related('category'), slug=slug, is_published=True)
        # Count a real reader opening the post (not a crawler). One atomic
        # UPDATE, so two readers at once cannot overwrite each other.
        agent = request.META.get('HTTP_USER_AGENT', '').lower()
        if not any(b in agent for b in ('bot', 'crawl', 'spider', 'slurp', 'preview')):
            Blog.objects.filter(pk=blog.pk).update(views=F('views') + 1)
        serializer = BlogDetailSerializer(blog, context={'request': request})
        return Response(serializer.data)
