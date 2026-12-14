<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your payment terms</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 24px;font-size:16px;font-weight:600;">{{ store.name | escape }}</p>
                {%- if kind == 'terms_removed' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Your payment terms have ended</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">We've ended the payment terms for {{ business | escape }}. New orders are paid at checkout. Invoices already open on terms are still due on their due dates.</p>
                {%- else %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Your credit limit has changed</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">We've lowered the credit limit for {{ business | escape }} from {{ credit_limit_before | currency }} to {{ credit_limit | currency }}. Orders on terms can't take what you owe us past the new limit.</p>
                {%- endif %}
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;white-space:pre-line;"><strong>Our reasons</strong>
{{ reasons | escape }}</p>
                {%- if notice_text %}
                <p style="margin:0 0 16px;font-size:13px;line-height:20px;color:#616e7c;white-space:pre-line;">{{ notice_text | escape }}</p>
                {%- endif %}
                {%- if store.support_email %}
                <p style="margin:0;font-size:13px;line-height:20px;color:#616e7c;">Questions? Email <a href="mailto:{{ store.support_email }}" style="color:#616e7c;">{{ store.support_email }}</a>.</p>
                {%- endif %}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
