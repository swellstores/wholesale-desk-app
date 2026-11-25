<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Payment reminder</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 24px;font-size:16px;font-weight:600;">{{ store.name | escape }}</p>
                {%- assign inv = invoice_number | default: order_number %}
                {%- if kind == 'hold' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">New orders on terms are on hold</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">{{ overdue_count }} {% if overdue_count == 1 %}invoice is{% else %}invoices are{% endif %} overdue, so new orders can't be paid on terms until {% if overdue_count == 1 %}it's{% else %}they're{% endif %} paid. The oldest is invoice {{ inv }}, {{ amount | currency }}, due on {{ date_due | date: '%b %d, %Y' }}.</p>
                {%- elsif kind == 'overdue' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Invoice {{ inv }} is overdue</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">Invoice {{ inv }} for order {{ order_number }} was due on {{ date_due | date: '%b %d, %Y' }} and {{ amount | currency }} is still open. Please pay it as soon as you can. If you've already sent the payment, thank you, and please ignore this email.</p>
                {%- elsif kind == 'due_today' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Invoice {{ inv }} is due today</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">{{ amount | currency }} for order {{ order_number }} is due today, {{ date_due | date: '%b %d, %Y' }}, under your payment terms.</p>
                {%- else %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Invoice {{ inv }} is due soon</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">A friendly reminder: {{ amount | currency }} for order {{ order_number }} is due on {{ date_due | date: '%b %d, %Y' }}, under your payment terms.</p>
                {%- endif %}
                {%- if how_to_pay %}
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;white-space:pre-line;"><strong>How to pay</strong>
{{ how_to_pay | escape }}</p>
                {%- endif %}
                <p style="margin:0 0 24px;">
                  <a href="{% if invoice_url %}{{ invoice_url }}{% else %}{{ store.url }}/account{% endif %}" style="display:inline-block;padding:10px 20px;background-color:#1f2933;color:#ffffff;font-size:15px;line-height:20px;text-decoration:none;border-radius:6px;">{% if invoice_url %}View invoice{% else %}Your account{% endif %}</a>
                </p>
                {%- if store.support_email %}
                <p style="margin:0;font-size:13px;line-height:20px;color:#616e7c;">Questions about this invoice? Email <a href="mailto:{{ store.support_email }}" style="color:#616e7c;">{{ store.support_email }}</a>.</p>
                {%- endif %}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
