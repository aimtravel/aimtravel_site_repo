from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("apply", "0007_application_id_card_number_text")]

    operations = [
        migrations.AlterField(
            model_name="application",
            name="middle_name",
            field=models.CharField(blank=True, max_length=30),
        ),
    ]
