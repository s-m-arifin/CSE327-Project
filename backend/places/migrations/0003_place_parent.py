import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("places", "0002_area_parent"),
    ]

    operations = [
        migrations.AddField(
            model_name="place",
            name="parent",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                related_name="child_places", to="places.place"),
        ),
    ]
