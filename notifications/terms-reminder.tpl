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
                {%- if kind == 'overdue' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Payment for order {{ order_number }} is overdue</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">Order {{ order_number }} was due on {{ date_due | date: '%b %d, %Y' }} and {{ amount | currency }} is still open. Please pay it as soon as you can. If you've already sent the payment, thank you, and please ignore this email.</p>
                {%- else %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Payment for order {{ order_number }} is due soon</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">A friendly reminder: {{ amount | currency }} for order {{ order_number }} is due on {{ date_due | date: '%b %d, %Y' }}, under your payment terms.</p>
                {%- endif %}
                <p style="margin:0 0 24px;">
                  <a href="{{ store.url }}/account" style="display:inline-block;padding:10px 20px;background-color:#1f2933;color:#ffffff;font-size:15px;line-height:20px;text-decoration:none;border-radius:6px;">Your account</a>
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
