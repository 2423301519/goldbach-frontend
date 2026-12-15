# Include in the main HTTPS server before the research-changes regex.
# Only public documents are eligible. The policy can later select a cohort here.
location ~ ^/(?:community/|ratings/|problems/(?:[a-z0-9-]+/)?|versions|research-changes)?$ {
    error_page 418 401 403 500 = @gb_frontend_old;
    if ($host != www.goldbach.tech) { return 418; }
    if ($request_method !~ ^(GET|HEAD)$) { return 418; }
    if ($arg_entry = legacy) { return 418; }
    if (-f /var/lib/goldbach-frontend-live/hold) { return 418; }
    if (!-f /var/lib/goldbach-frontend-live/current/zh$uri$gb_page_suffix) { return 418; }

    set $gb_document_method $request_method;
    auth_request /_gb_frontend_document;
    auth_request_set $gb_folder $gb_web_page;
    auth_request_set $gb_web_language $upstream_http_content_language;
    auth_request_set $gb_renewal $upstream_http_set_cookie;
    auth_request_set $gb_request_id $upstream_http_x_request_id;

    root /var/lib/goldbach-frontend-live;
    try_files /$gb_folder/$gb_page_language$uri$gb_page_suffix @gb_frontend_old;
    default_type text/html;
    charset utf-8;
    etag off;
    if_modified_since off;
    open_file_cache off;
    add_header Cache-Control "private, no-store";
    add_header Content-Language $gb_page_language;
    add_header Set-Cookie $gb_renewal;
    add_header X-Request-Id $gb_request_id;
    add_header X-Goldbach-Frontend main;
    add_header X-Content-Type-Options nosniff;
    add_header X-Frame-Options DENY;
    add_header Referrer-Policy strict-origin-when-cross-origin;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()";
    add_header Cross-Origin-Opener-Policy same-origin-allow-popups;
}

location = /_gb_frontend_document {
    internal;
    proxy_pass_request_body off;
    proxy_method $gb_document_method;
    proxy_set_header Content-Length "";
    proxy_set_header Connection "";
    proxy_set_header Accept-Encoding "";
    proxy_set_header Host $host;
    proxy_set_header X-Goldbach-Client-IP $remote_addr;
    proxy_http_version 1.1;
    proxy_pass http://goldbach_prod_compose$request_uri;
}

location @gb_frontend_old {
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Goldbach-Client-IP $remote_addr;
    proxy_pass http://goldbach_prod_compose;
}

location ~ "^/_frontend/[0-9a-f]{64}/preferences\.js$" {
    if ($host != www.goldbach.tech) { return 404; }
    root /var/lib/goldbach-frontend-live;
    try_files $uri =404;
    types { text/javascript js; }
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options nosniff;
}
