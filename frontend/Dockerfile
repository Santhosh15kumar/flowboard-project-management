
FROM node:24-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG API_BASE_URL
RUN node --input-type=commonjs -e '\
    const fs = require("node:fs"); \
    const apiBaseUrl = (process.argv[1] ?? "").trim(); \
    if (!apiBaseUrl || apiBaseUrl.includes("__SET_PRODUCTION_API_URL__")) throw new Error("API_BASE_URL build argument is required."); \
    if (apiBaseUrl !== "/api") { \
    let parsed; \
    try { parsed = new URL(apiBaseUrl); } catch { throw new Error("API_BASE_URL must be /api or an absolute HTTP or HTTPS URL."); } \
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("API_BASE_URL must use HTTP or HTTPS."); \
    const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, ""); \
    const isLocalhost = hostname === "localhost" || hostname.endsWith(".localhost"); \
    const isIpv4Loopback = /^127(?:\.\d{1,3}){3}$/.test(hostname); \
    const isIpv6Loopback = hostname === "::1"; \
    if (isLocalhost || isIpv4Loopback || isIpv6Loopback || hostname === "0.0.0.0") throw new Error("API_BASE_URL cannot point to a loopback or unspecified host in production."); \
    } \
    const file = "src/environments/environment.prod.ts"; \
    const source = fs.readFileSync(file, "utf8"); \
    const property = "apiBaseUrl: " + String.fromCharCode(39) + "/api" + String.fromCharCode(39); \
    if (!source.includes(property) || source.includes("__SET_PRODUCTION_API_URL__")) throw new Error("Production API route was not found or still contains a placeholder."); \
    fs.writeFileSync(file, source.replace(property, "apiBaseUrl: " + JSON.stringify(apiBaseUrl.replace(/\/$/, ""))));' "$API_BASE_URL"

RUN npm run build -- --configuration production

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime

COPY --from=build /app/dist/flowboard/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
