from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("apply", "0006_application_sheets_sync")]

    operations = [
        migrations.AlterField(
            model_name="application",
            name="middle_name",
            field=models.CharField(blank=True, max_length=30),
        ),
    ]
