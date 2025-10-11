# Lithograph Static Site

This repository contains the static assets for the **lithograph.noelith.dev** subdomain. The site is a single `index.html` file that renders a point-visualisation canvas experience.

## Local preview

1. Clone or pull this repository onto your machine.
2. Open `index.html` directly in a browser, or serve the folder with a simple HTTP server (for example `python3 -m http.server`).

## Deployment

The files in this repository are deployed on the production server at `/home/lithograph`.

- **Web server:** Nginx (`nginx.service`) serves the content directly from this directory.
- **Virtual host:** `/etc/nginx/sites-enabled/lithograph.noelith.dev` points the document root at `/home/lithograph` and redirects HTTP → HTTPS.
- **TLS:** Certificates are managed by Certbot and stored under `/etc/letsencrypt/live/lithograph.noelith.dev/`.
- **DNS:** `lithograph.noelith.dev` is a CNAME that resolves to `noelith.dev`, which points to the server's IP.

To deploy updates, copy or commit new static files to this directory and reload Nginx if you change the server configuration:

```bash
sudo systemctl reload nginx
```

## Maintenance notes

- Monitor certificate renewals via `certbot renew --dry-run`.
- Review Nginx logs located at `/var/log/nginx/lithograph.access.log` and `/var/log/nginx/lithograph.error.log`.
