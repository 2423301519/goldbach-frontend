# Include only in the existing staging origin TLS server. All other requests keep
# the original proxy, including its staging access checks, headers and timeouts.
location = /__staging/frontend.json {
    alias /var/lib/goldbach-frontend/current/frontend.json;
    default_type application/json;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex, nofollow" always;
}

location ~ ^/(?:community|ratings|problems(?:/[a-z0-9-]+)?)$ {
    absolute_redirect off;
    return 308 $uri/$is_args$args;
}

location ~ ^/(?:index\.html|community/|ratings/|problems/(?:[a-z0-9-]+/)?|research-changes/?|versions/?)?$ {
    root /var/lib/goldbach-frontend/current;
    try_files /index.html =503;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex, nofollow" always;
}

location ~ ^/admin(?:/|/index\.html)?$ {
    root /var/lib/goldbach-frontend/current;
    try_files /admin/index.html =503;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex, nofollow" always;
}

location ^~ /assets/ {
    root /var/lib/goldbach-frontend/shared;
    types {
        application/javascript js;
        text/css css;
        font/ttf ttf;
        font/woff woff;
        font/woff2 woff2;
        image/svg+xml svg;
        image/png png;
        image/jpeg jpg;
        image/webp webp;
    }
    try_files $uri =404;
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Robots-Tag "noindex" always;
}

location ~ ^/(?:agent-icons\.svg|goldbach-icon\.(?:png|svg)|participation-github-star\.jpg|preferences\.js|sponsor-settings\.css|sponsor-upload\.js|stage-results\.(?:html|png)|theme\.js|wechat\.svg)$ {
    root /var/lib/goldbach-frontend/current;
    try_files $uri =404;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex, nofollow" always;
}
