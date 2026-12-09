import re
from rest_framework import serializers
from .models import Enquiry, EnquiryItem


class EnquiryItemInputSerializer(serializers.Serializer):
    id = serializers.CharField(required=False, allow_blank=True)
    name = serializers.CharField()
    brand = serializers.CharField(required=False, allow_blank=True)
    category = serializers.CharField(required=False, allow_blank=True)
    sku = serializers.CharField(required=False, allow_blank=True)
    img = serializers.CharField(required=False, allow_blank=True)
    qty = serializers.IntegerField(min_value=1, default=1)


class EnquiryCreateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2)
    email = serializers.EmailField()
    phone = serializers.CharField(min_length=7, max_length=20)
    city = serializers.CharField()
    state = serializers.CharField()
    country = serializers.CharField(default='India')
    businessType = serializers.ChoiceField(choices=['Dealer', 'Distributor', 'Retailer', 'Customer', 'Other'])
    company = serializers.CharField(required=False, allow_blank=True, default='')
    message = serializers.CharField(required=False, allow_blank=True, default='')
    page = serializers.CharField(required=False, allow_blank=True, default='', max_length=300)
    items = EnquiryItemInputSerializer(many=True)

    def validate_phone(self, value):
        if not re.match(r'^[\d\s\+\(\)\-]{7,20}$', value):
            raise serializers.ValidationError('Invalid phone number format.')
        return value

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError('At least one product must be in the enquiry.')
        return value

    def create(self, validated_data):
        items_data = validated_data.pop('items')
        business_type_map = {
            'Dealer': 'dealer',
            'Distributor': 'distributor',
            'Retailer': 'retailer',
            'Customer': 'customer',
            'Other': 'other',
        }
        enquiry = Enquiry.objects.create(
            full_name=validated_data['name'],
            email=validated_data['email'],
            phone=validated_data['phone'],
            city=validated_data['city'],
            state=validated_data['state'],
            country=validated_data.get('country', 'India'),
            business_type=business_type_map.get(validated_data['businessType'], 'customer'),
            company_name=validated_data.get('company', ''),
            message=validated_data.get('message', ''),
            source_page=validated_data.get('page', ''),
        )
        for item in items_data:
            from products.models import Product
            product_obj = None
            product_id_slug = item.get('id', '')
            if product_id_slug:
                product_obj = Product.objects.filter(slug=product_id_slug).first()
            EnquiryItem.objects.create(
                enquiry=enquiry,
                product=product_obj,
                product_name=item['name'],
                product_sku=item.get('sku', ''),
                brand=item.get('brand', '')[:100],
                category=item.get('category', '')[:100],
                image=item.get('img', '')[:500],
                site_id=product_id_slug[:120],
                quantity=item.get('qty', 1),
            )
        return enquiry


class WebsiteMessageSerializer(serializers.Serializer):
    """The Contact and Request-a-quote forms."""
    kind = serializers.ChoiceField(choices=['contact', 'quote'])
    name = serializers.CharField(min_length=2, max_length=200)
    # Optional for a 'contact' message: the site-wide chat box asks for a phone
    # number instead. A quote request still needs an email to be answered.
    email = serializers.EmailField(required=False, allow_blank=True, default='')
    phone = serializers.CharField(required=False, allow_blank=True, default='', max_length=30)
    company = serializers.CharField(required=False, allow_blank=True, default='', max_length=200)
    subject = serializers.CharField(required=False, allow_blank=True, default='', max_length=200)
    product = serializers.CharField(required=False, allow_blank=True, default='', max_length=200)
    quantity = serializers.CharField(required=False, allow_blank=True, default='', max_length=100)
    message = serializers.CharField(min_length=2)
    page = serializers.CharField(required=False, allow_blank=True, default='', max_length=300)

    def validate_phone(self, value):
        if value and not re.match(r'^[\d\s\+\(\)\-]{7,20}$', value):
            raise serializers.ValidationError('Invalid phone number format.')
        return value

    def validate(self, data):
        # Every message needs some way to reach the sender back.
        if not data.get('email') and not data.get('phone'):
            raise serializers.ValidationError({'phone': 'Please give a phone number or an email.'})
        # The site-wide chat box has no email field, so its phone number must be a
        # real 10-digit Indian mobile (an optional +91 / 91 / 0 in front).
        if data.get('subject') == 'Chat enquiry':
            digits = re.sub(r'\D', '', data.get('phone', ''))
            if len(digits) == 12 and digits.startswith('91'):
                digits = digits[2:]
            elif len(digits) == 11 and digits.startswith('0'):
                digits = digits[1:]
            if not re.fullmatch(r'[6-9]\d{9}', digits) or len(set(digits)) == 1:
                raise serializers.ValidationError({'phone': 'Enter a valid 10-digit mobile number.'})
        if data['kind'] == 'quote' and not data.get('email'):
            raise serializers.ValidationError({'email': 'This field is required.'})
        return data

    def create(self, data):
        from .models import WebsiteMessage
        return WebsiteMessage.objects.create(
            kind=data['kind'], full_name=data['name'], email=data['email'],
            phone=data.get('phone', ''), company_name=data.get('company', ''),
            subject=data.get('subject', ''), product_interest=data.get('product', ''),
            quantity=data.get('quantity', ''), message=data['message'],
            source_page=data.get('page', ''),
        )
