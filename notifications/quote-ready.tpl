<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your quote is ready</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2933;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:8px;">
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 24px;font-size:16px;font-weight:600;">{{ store.name | escape }}</p>
                <h1 style="margin:0 0 8px;font-size:20px;line-height:28px;font-weight:600;">Your quote {{ number }} is ready</h1>
                {%- if po_number %}
                <p style="margin:0 0 16px;font-size:14px;line-height:20px;color:#616e7c;">Your PO {{ po_number | escape }}</p>
                {%- endif %}
                {%- if reply %}
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;white-space:pre-line;">{{ reply | escape }}</p>
                {%- endif %}
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:14px;line-height:20px;border-collapse:collapse;">
                  <tr>
                    <th align="left" style="padding:8px 8px 8px 0;border-bottom:1px solid #e4e7eb;font-weight:600;">Item</th>
                    <th align="right" style="padding:8px;border-bottom:1px solid #e4e7eb;font-weight:600;">Qty</th>
                    <th align="right" style="padding:8px;border-bottom:1px solid #e4e7eb;font-weight:600;">Each</th>
                    <th align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #e4e7eb;font-weight:600;">Total</th>
                  </tr>
                  {%- for item in items %}
                  {%- assign each = item.price_quoted | default: item.price %}
                  <tr>
                    <td style="padding:8px 8px 8px 0;border-bottom:1px solid #e4e7eb;">
                      {{ item.product_name | escape }}{% if item.variant_name %}<br><span style="color:#616e7c;">{{ item.variant_name | escape }}</span>{% endif %}
                      {%- if item.sku %}<br><span style="color:#616e7c;font-size:12px;">{{ item.sku | escape }}</span>{% endif %}
                    </td>
                    <td align="right" style="padding:8px;border-bottom:1px solid #e4e7eb;">{{ item.quantity }}</td>
                    <td align="right" style="padding:8px;border-bottom:1px solid #e4e7eb;">{{ each | currency }}</td>
                    <td align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #e4e7eb;">{{ each | times: item.quantity | currency }}</td>
                  </tr>
                  {%- endfor %}
                  <tr>
                    <td colspan="3" align="right" style="padding:12px 8px 0 0;font-weight:600;">Quoted total</td>
                    <td align="right" style="padding:12px 0 0 8px;font-weight:600;">{{ total | default: total_requested | currency }}</td>
                  </tr>
                </table>
                <p style="margin:0 0 16px;font-size:13px;line-height:20px;color:#616e7c;">Before shipping and tax.{% if date_expires %} This quote is valid until {{ date_expires | date: '%b %d, %Y' }}.{% endif %}</p>
                <p style="margin:0 0 24px;">
                  <a href="{{ store.url }}/account" style="display:inline-block;padding:10px 20px;background-color:#1f2933;color:#ffffff;font-size:15px;line-height:20px;text-decoration:none;border-radius:6px;">Review and accept</a>
                </p>
                <p style="margin:0;font-size:13px;line-height:20px;color:#616e7c;">Sign in to your account to accept the quote; we'll prepare a checkout at these prices.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
