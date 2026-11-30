<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>New wholesale application</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">New wholesale application: {{ company | escape }}</h1>
                {%- if status == 'approved' %}
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">It was approved automatically (Approval and ordering, in the Wholesale Desk settings). It got prices only: give payment terms in Apps › Wholesale.</p>
                {%- endif %}
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:15px;line-height:24px;">
                  <tr><td style="padding:2px 16px 2px 0;color:#616e7c;width:130px;">Contact</td><td>{{ first_name | escape }} {{ last_name | escape }}</td></tr>
                  <tr><td style="padding:2px 16px 2px 0;color:#616e7c;">Email</td><td>{{ email | escape }}</td></tr>
                  {%- if phone %}<tr><td style="padding:2px 16px 2px 0;color:#616e7c;">Phone</td><td>{{ phone | escape }}</td></tr>{% endif %}
                  {%- if business_type %}<tr><td style="padding:2px 16px 2px 0;color:#616e7c;">Business</td><td>{{ business_type | escape }}</td></tr>{% endif %}
                  {%- if tax_id %}<tr><td style="padding:2px 16px 2px 0;color:#616e7c;">EIN or permit</td><td>ending {{ tax_id | slice: -4, 4 | escape }}</td></tr>{% endif %}
                  {%- if website %}<tr><td style="padding:2px 16px 2px 0;color:#616e7c;">Website</td><td>{{ website | escape }}</td></tr>{% endif %}
                  {%- if city or country %}<tr><td style="padding:2px 16px 2px 0;color:#616e7c;">Location</td><td>{{ city | escape }}{% if city and country %}, {% endif %}{{ country | escape }}</td></tr>{% endif %}
                </table>
                {%- if message %}
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;white-space:pre-line;">{{ message | escape }}</p>
                {%- endif %}
                <p style="margin:0;font-size:15px;line-height:24px;">Review it in your dashboard under Apps → Wholesale → Applications, where you can approve or decline it.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
