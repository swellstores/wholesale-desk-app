<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your statement</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 24px;font-size:16px;font-weight:600;">{{ store.name | escape }}</p>
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Your statement{% if company_name %} for {{ company_name | escape }}{% endif %}</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">As of {{ date_created | date: '%b %d, %Y' }}, {{ total | currency }} is open on {{ open_count }} {% if open_count == 1 %}invoice{% else %}invoices{% endif %}{% if overdue > 0 %}, and {{ overdue | currency }} of it is past due{% endif %}.{% if received > 0 %} Payments received in the last 90 days: {{ received | currency }}.{% endif %}</p>
                {%- if how_to_pay %}
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;white-space:pre-line;"><strong>How to pay</strong>
{{ how_to_pay | escape }}</p>
                {%- endif %}
                <p style="margin:0 0 24px;">
                  <a href="{% if statement_url %}{{ statement_url }}{% else %}{{ store.url }}/account{% endif %}" style="display:inline-block;padding:10px 20px;background-color:#1f2933;color:#ffffff;font-size:15px;line-height:20px;text-decoration:none;border-radius:6px;">{% if statement_url %}View statement{% else %}Your account{% endif %}</a>
                </p>
                {%- if store.support_email %}
                <p style="margin:0;font-size:13px;line-height:20px;color:#616e7c;">Questions about your statement? Email <a href="mailto:{{ store.support_email }}" style="color:#616e7c;">{{ store.support_email }}</a>.</p>
                {%- endif %}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
