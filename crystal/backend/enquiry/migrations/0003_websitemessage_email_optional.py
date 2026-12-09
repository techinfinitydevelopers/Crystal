from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('enquiry', '0002_websitemessage_enquiry_source_page_enquiryitem_brand_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='websitemessage',
            name='email',
            field=models.EmailField(blank=True, help_text='Optional for the chat box, which asks for a phone number instead.', max_length=254),
        ),
    ]
