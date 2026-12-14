#!/bin/sh
# Prueba el Caddyfile real con contenedores descartables: sin imagenes propias, sin puertos publicados, sin salida a
# internet y sin tocar el proyecto de la tienda. Necesita Docker y la imagen oficial de Caddy.
# Uso (desde la raiz del frontend): sh docker/proxy-test.sh
export MSYS_NO_PATHCONV=1
IMAGE=caddy:2.11.9-alpine
HERE=$(pwd -W 2>/dev/null || pwd)
P=vinoteca-proxytest
FAILED=0

check() { # descripcion, esperado, obtenido
    if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FALLA $1: se esperaba '$2', llego '$3'"; FAILED=1; fi
}

cleanup() {
    docker rm -f $P-web $P-api $P-public >/dev/null 2>&1
    docker network rm $P-private $P-outside >/dev/null 2>&1
}
trap cleanup EXIT

docker network create --internal $P-private >/dev/null || exit 1
# Direcciones que no son privadas: un cliente al que no hay que creerle las cabeceras.
docker network create --internal --subnet 203.0.113.0/24 $P-outside >/dev/null || exit 1

# Backend falso: responde lo que recibio, para ver que le llega.
docker run -d --name $P-api --network $P-private --network-alias app $IMAGE sh -c 'printf "%s\n" \
    "{" "admin off" "}" ":8081 {" \
    "header X-Frame-Options DENY" \
    "handle /api/falta {" \
    "respond \"no-existe\" 404" \
    "}" \
    "handle {" \
    "respond \"path={uri} xff={header.X-Forwarded-For} proto={header.X-Forwarded-Proto} fhost={header.X-Forwarded-Host} host={host} fport={header.X-Forwarded-Port} fwd={header.Forwarded}\" 200" \
    "}" \
    "}" > /tmp/Caddyfile && exec caddy run --config /tmp/Caddyfile --adapter caddyfile' >/dev/null || exit 1

docker run -d --name $P-web --network $P-private --network-alias web -v "$HERE/Caddyfile:/etc/caddy/Caddyfile:ro" \
    $IMAGE sh -c 'mkdir -p /srv && echo INDEX > /srv/index.html && echo APP > /srv/main-ABCD1234.js \
    && exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile' >/dev/null || exit 1
docker network connect --alias web-public $P-outside $P-web || exit 1

docker run -d --name $P-public --network $P-outside $IMAGE sleep 300 >/dev/null || exit 1

# Sin backend falso o sin web no hay nada que probar: varias comprobaciones saldrian bien sobre respuestas vacias.
# Se espera a que los dos respondan y, si no lo hacen, se corta con sus registros.
ready() { # contenedor, url, comienzo esperado de la respuesta
    for _ in 1 2 3 4 5 6 7 8 9 10; do
        case "$(docker exec $1 wget -q -T 2 -O - "$2" 2>/dev/null)" in "$3"*) return 0 ;; esac
        sleep 1
    done
    return 1
}
abort() { # descripcion, contenedor
    echo "ERROR: $1 no responde. No se ejecuto ninguna prueba."
    docker logs $2 2>&1 | tail -5
    exit 1
}
ready $P-api http://127.0.0.1:8081/api/listo "path=/api/listo" || abort "el backend falso" $P-api
ready $P-api http://web/healthz ok || abort "el servidor web" $P-web

# wget de busybox: cuerpo y codigo de estado de una ruta, pedidos desde la red privada.
body() { docker exec $P-api wget -q -O - "$@" 2>/dev/null; }
headers() { docker exec $P-api wget -q -S -O /dev/null "$@" 2>&1 | tr -d '\r'; }
status() { headers "$@" | grep -m1 "HTTP/" | awk '{print $2}'; }
# Respuesta completa: wget no muestra el cuerpo de un error. La entrada queda abierta un momento porque, si se cierra
# antes de la respuesta, Caddy da el pedido por cancelado.
raw() { docker exec $P-api sh -c "{ printf 'GET $1 HTTP/1.0\r\nHost: web\r\n\r\n'; sleep 1; } | nc web 80" | tr -d '\r'; }

check "healthz" ok "$(body http://web/healthz)"
for route in / /orders /orders/123 /management/payment-management "/pagos/mercadopago/retorno?x=1" "/verify-email?token=a.b"; do
    check "ruta de Angular $route" INDEX "$(body "http://web$route")"
done
check "archivo compilado" APP "$(body http://web/main-ABCD1234.js)"
check "archivos inexistentes" "404 404" "$(status http://web/chunk-NOEXISTE.js) $(status http://web/assets/no.png)"
check "cache inmutable" 1 "$(headers http://web/main-ABCD1234.js | grep -c immutable)"
check "index sin cache" 1 "$(headers http://web/orders | grep -ci 'cache-control: no-cache')"

check "la API llega al backend" "path=/api/products?page=0" "$(body "http://web/api/products?page=0" | cut -d' ' -f1)"
check "error de API conserva el estado" 404 "$(status http://web/api/falta)"
error=$(raw /api/falta)
check "error de API no es la pagina" "404 no-existe" "$(echo "$error" | awk 'NR==1 {print $2}') $(echo "$error" | tail -n 1)"
check "la API conserva sus cabeceras" "X-Frame-Options: DENY" \
    "$(headers http://web/api/eco | grep -i 'x-frame-options' | sed 's/^ *//')"
missing=$(headers http://web/chunk-NOEXIST1.js)
check "404 sin cache larga" "404 0" "$(echo "$missing" | grep -m1 "HTTP/" | awk '{print $2}') $(echo "$missing" | grep -c immutable)"
check "/api pelado" 404 "$(status http://web/api)"
for path in /actuator /actuator/health /actuator/health/readiness /actuator/env /swagger-ui.html /swagger-ui/index.html \
    /v3/api-docs /v3/api-docs.yaml /v3/api-docs/swagger-config /api/../actuator/health; do
    check "bloqueado $path" 404 "$(status "http://web$path")"
done

# Desde una direccion privada (el tunel): se cree en CF-Connecting-IP y, sin ella, en la ultima de X-Forwarded-For.
got() { body "$@" http://web/api/eco; }
check "IP de Cloudflare" "xff=198.51.100.7" "$(got --header "CF-Connecting-IP: 198.51.100.7" \
    --header "X-Forwarded-For: 198.51.100.99" | cut -d' ' -f2)"
check "IP antepuesta no cuenta" "xff=198.51.100.8" "$(got --header "X-Forwarded-For: 1.2.3.4, 198.51.100.8" | cut -d' ' -f2)"
check "https del tunel se conserva" "proto=https" "$(got --header "X-Forwarded-Proto: https" | cut -d' ' -f3)"
# Spring Boot (native) toma el dominio de Host; las otras cabeceras no deben llegarle desde el cliente.
check "Host se conserva y no pasan X-Forwarded-Host, -Port ni Forwarded" "fhost= host=tienda.example.test fport= fwd=" \
    "$(got --header "Host: tienda.example.test" --header "X-Forwarded-Host: ajeno.example" --header "X-Forwarded-Port: 1" \
        --header "Forwarded: for=1.2.3.4" | cut -d' ' -f4-)"

# Desde una direccion publica no se cree nada de lo que diga el cliente.
outside=$(docker inspect $P-public --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')
forged=$(docker exec $P-public wget -q -O - --header "CF-Connecting-IP: 198.51.100.7" \
    --header "X-Forwarded-For: 198.51.100.9" --header "X-Forwarded-Proto: https" http://web-public/api/eco 2>/dev/null)
check "cliente publico: IP real" "xff=$outside" "$(echo "$forged" | cut -d' ' -f2)"
check "cliente publico: protocolo real" "proto=http" "$(echo "$forged" | cut -d' ' -f3)"

[ $FAILED -eq 0 ] && echo "Todo correcto." || echo "Hay fallas."
exit $FAILED
