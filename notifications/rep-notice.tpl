<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ company_name | escape }}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                {%- if kind == 'quote' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Quote request from {{ company_name | escape }}</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">{{ buyer_name | default: 'A buyer' | escape }} asked for {% if number %}quote {{ number | escape }}{% else %}a quote{% endif %}{% if amount %}, {{ amount | currency }} at your current prices{% endif %}.</p>
                <p style="margin:0;font-size:15px;line-height:24px;">Price it in your dashboard under Apps → Wholesale → Quotes.</p>
                {%- elsif kind == 'overdue' %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">{{ company_name | escape }}: invoice {{ number | escape }} is overdue</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">{% if amount %}{{ amount | currency }} is still owed{% else %}It's still unpaid{% endif %}{% if date_due %}, due {{ date_due | date: '%b %d, %Y' }}{% endif %}. The company was sent an overdue reminder today.</p>
                <p style="margin:0;font-size:15px;line-height:24px;">See its open invoices in your dashboard under Apps → Wholesale → Companies.</p>
                {%- else %}
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">{{ company_name | escape }} accepted your invitation</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">{{ buyer_name | default: 'The business' | escape }} sent the application, and the account was approved as invited. You're the company's sales rep.</p>
                <p style="margin:0;font-size:15px;line-height:24px;">See it in your dashboard under Apps → Wholesale → Companies.</p>
                {%- endif %}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
