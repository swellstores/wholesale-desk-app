<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Join {{ company_name | escape }} at {{ store.name | escape }}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 24px;font-size:16px;font-weight:600;">{{ store.name | escape }}</p>
                <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;font-weight:600;">Join {{ company_name | escape }} at {{ store.name | escape }}</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">{{ invited_by_name | default: "Your colleague" | escape }} invited you to order wholesale for {{ company_name | escape }}{% if role == "admin" %} as an admin: you can also invite colleagues and keep your company's locations{% endif %}. You'll share your company's prices, payment terms and ship-to locations.</p>
                <p style="margin:0 0 24px;">
                  <a href="{{ store.url }}/wholesale/apply?invite={{ id }}.{{ token }}" style="display:inline-block;padding:10px 20px;background-color:#1f2933;color:#ffffff;font-size:15px;line-height:20px;text-decoration:none;border-radius:6px;">Accept the invitation</a>
                </p>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;">Sign in, or create an account, with {{ email | escape }} to accept. The link works until {{ date_expires | date: '%b %d, %Y' }}.</p>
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
