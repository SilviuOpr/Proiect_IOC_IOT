# architecture diagram

diagrama prezinta arhitectura tinta smartflow urban grid, inclusiv docker
compose, segmentarea retelelor, vpn-ul pentru teren, firewall-urile,
protocoalele de transport si canalul de avarie. versiunea completa este in
`arhitectura_smartflow_finala.drawio`; implementarea curenta ramane un
prototip local node.js.

## application architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
~~~mermaid
flowchart TD
    subgraph External["zona externa"]
        Browser["client de demonstratie"]
    end
    subgraph Edge["zona edge si docker"]
        FirewallEdge["firewall edge"]
        Nginx["nginx reverse proxy"]
        Docker["docker compose"]
    end
    subgraph App["zona aplicatie"]
        FirewallApp["firewall intern"]
        C2["html css javascript c2"]
        Api["fastapi api"]
        Map["leaflet openstreetmap osrm"]
        Collector["colector TomTom server-side"]
    end
    subgraph Iot["zona internet of things"]
        FirewallIot["firewall iot"]
        Vpn["vpn wireguard sau ipsec"]
        Mqtt["mosquitto mqtt mtls"]
        Hmac["hmac sha256"]
        Simulator["simulator iot"]
    end
    subgraph Field["zona teren"]
        RoadSensors["senzori in asfalt"]
        LightSensors["senzori pe semafoare"]
        LocalController["controler local"]
    end
    subgraph Observability["zona observabilitate"]
        Grafana["grafana bi"]
        Prometheus["prometheus metrici"]
        TomTomDb[("sqlite snapshot-uri TomTom")]
    end
    subgraph ExternalTraffic["serviciu extern trafic"]
        TomTom["TomTom Traffic API"]
    end

    Browser -->|"https tls 1.3"| FirewallEdge
    Browser -->|"mfa fido2 sau totp"| C2
    FirewallEdge -->|"80 si 443 filtrate"| Nginx
    Nginx -->|"trafic intern"| FirewallApp
    Docker -->|"izoleaza containerele"| Nginx
    FirewallApp -->|"rest si websocket"| C2
    C2 -->|"api cu rbac"| Api
    C2 -->|"harta si rerutare pe strazi"| Map
    Api -->|"mqtt tls 1.3 si hmac"| FirewallIot
    FirewallIot -->|"acl pe topic"| Mqtt
    Mqtt -->|"telemetrie validata"| Api
    Api -->|"comenzi autorizate"| Mqtt
    Vpn -->|"tunel autentificat"| FirewallIot
    Mqtt -->|"verifica integritatea"| Hmac
    Simulator -->|"telemetrie mqtt mtls 1.3"| Mqtt
    RoadSensors -->|"cablu local"| LocalController
    LightSensors -->|"cablu local"| LocalController
    LocalController -->|"mqtt mtls 1.3 si hmac"| Vpn
    Vpn -->|"comenzi autorizate"| LocalController
    Api -->|"metrici"| Prometheus
    Grafana -->|"promql intern"| Prometheus
    TomTom -->|"https tls 1.3"| Collector
    Collector -->|"snapshot validat"| TomTomDb
    TomTomDb -->|"date cache-uite"| C2
    Simulator -.->|"canal de avarie si mod local"| Api
~~~

### technology stack summary

| strat | tehnologie | versiune | scop |
| :--- | :--- | :--- | :--- |
| runtime | docker compose | planificat | ruleaza serviciile in containere si retele separate |
| edge | nginx reverse proxy | stabila | tls, rate limit si filtrare |
| aplicatie | html5 css3 javascript | implementat | consola de comanda si control |
| harta | leaflet 1.9.4 si openstreetmap | implementat | harta interactiva si tile-uri |
| rutare | osrm | implementat | geometrie reala pe reteaua de strazi |
| aplicatie | fastapi | planificat | api, autorizare si interlock |
| mesaje | mosquitto mqtt cu mtls | planificat | primeste, verifica si distribuie mesajele mqtt pe topicuri autorizate |
| simulator | javascript in browser | simulat | trafic, senzori si scenarii m4 |
| observabilitate | prometheus si grafana | planificat | metrici si panouri |
| date externe | TomTom Traffic API si SQLite | implementat | viteza si congestie live colectate server-side; snapshot-uri locale |
| securitate | vpn wireguard sau ipsec | planificat | tunel privat pentru controlerele din teren |
| securitate | mtls 1.3, certificate, hmac-sha256 si rbac | simulat/documentat | identitate, integritate si control acces |
| runtime | node.js si npm | implementat | server static local si pornire |

### data storage and external services

prototipul curent foloseste browserul, node.js, leaflet, tile-uri
openstreetmap si osrm pentru harta si rerutare. TomTom Traffic API este accesat
doar de server prin HTTPS, iar cheia ramane in variabila de mediu si nu ajunge
in browser. raspunsul este verificat pentru zona, timestamp, provider si campuri
numerice inainte de a fi salvat in SQLite. observabilitatea citeste snapshot-uri
cache-uite si afiseaza sursa si momentul colectarii; datele simulate sunt
marcate separat. arhitectura tinta ruleaza
serviciile in docker compose, iar senzorii ajung la broker printr-un tunel vpn
si mTLS. mosquitto este brokerul mqtt: primeste mesajele de la senzori,
verifica identitatea si acl-ul pe topic, apoi le distribuie serviciilor
autorizate; parsarea si validarea valorilor se fac in api si in serviciul de
validare. hmac inseamna hash-based message authentication code si permite
verificarea integritatii si a originii unui mesaj cu un secret comun.
versiunea curenta foloseste SQLite pentru snapshot-uri TomTom si audit local;
arhitectura tinta poate migra stocarea operationala si auditul la PostgreSQL.

### key architectural decisions

- segmentarea edge, aplicatie, internet of things si observabilitate limiteaza
  deplasarea laterala dupa compromiterea unui client sau a unei conexiuni;
- firewall-urile aplica reguli de tip deny implicit, iar accesul este permis
  numai pe protocoale si directii definite;
- interlock-ul si modul local sigur previn aplicarea unei comenzi invalide
  atunci cand api-ul, brokerul sau canalul principal nu este disponibil.
- mtls autentifica dispozitivul, iar validarea fizica, redundanta si calibrarea
  reduc riscul ca un dispozitiv autorizat sa transmita valori falsificate.
- TomTom este tratat ca sursa externa necontrolata: numai colectorul server-side
  poate interoga API-ul, iar interfata nu accepta valori TomTom trimise de client.

## component relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
~~~mermaid
flowchart LR
    subgraph Presentation["prezentare"]
        cBrowser["client"]
        cC2["consola c2 html css javascript"]
        cMap["leaflet openstreetmap osrm"]
        cGrafana["grafana"]
    end
    subgraph Business["logica de business"]
        cApi["api fastapi"]
        cAuth["autorizare rbac"]
        cInterlock["interlock siguranta"]
        cSensorValidation["validare telemetrie"]
    end
    subgraph Messaging["mesagerie si integritate"]
        cMqtt["broker mqtt mtls"]
        cHmac["validare hmac"]
        cVpn["vpn teren"]
    end
    subgraph Infrastructure["infrastructura"]
        cEdge["firewall edge si nginx"]
        cNetwork["firewall intern si firewall iot"]
        cRoad["senzori in asfalt"]
        cLights["senzori pe semafoare"]
        cLocal["controler local intersectie"]
        cSimulator["simulator iot"]
        cMetrics["prometheus"]
        cTomTomCollector["colector TomTom server-side"]
        cProvenance["validare provenienta si schema"]
        cTomTomDb[("sqlite snapshot-uri")]
    end
    subgraph ExternalTrafficLayer["serviciu extern"]
        cTomTom["TomTom Traffic API"]
    end

    cBrowser -->|"https tls 1.3"| cEdge
    cEdge -->|"trafic filtrat"| cC2
    cC2 -->|"harta"| cMap
    cC2 -->|"rest si websocket planificat"| cApi
    cApi -->|"verifica"| cAuth
    cApi -->|"valideaza"| cInterlock
    cApi -->|"verifica increderea"| cSensorValidation
    cApi -->|"semneaza"| cHmac
    cHmac -->|"mqtt tls"| cMqtt
    cVpn -->|"tunel privat"| cNetwork
    cSimulator -->|"telemetrie"| cNetwork
    cNetwork -->|"acl topic"| cMqtt
    cRoad -->|"date locale"| cLocal
    cLights -->|"stare si ups"| cLocal
    cLocal -->|"mqtt mtls si hmac"| cNetwork
    cApi -->|"metrici"| cMetrics
    cGrafana -->|"promql"| cMetrics
    cTomTom -->|"https tls 1.3"| cTomTomCollector
    cTomTomCollector -->|"raspuns json"| cProvenance
    cProvenance -->|"snapshot validat"| cTomTomDb
    cApi -->|"citeste cache"| cTomTomDb
    cNetwork -.->|"canal de avarie"| cApi
~~~

### component inventory

| componenta | strat | tip | responsabilitate |
| :--- | :--- | :--- | :--- |
| client | prezentare | client extern | trimite cereri prin https |
| consola c2 | prezentare | html css javascript | afiseaza exceptii si cere confirmari |
| harta si rutare | prezentare | leaflet openstreetmap osrm | afiseaza trasee reale pe strazi |
| grafana | prezentare | observabilitate | afiseaza metrici si recuperare |
| api fastapi | business | serviciu web planificat | valideaza cereri si publica decizii |
| autorizare rbac | business | control acces | verifica rolul si tokenul |
| interlock siguranta | business | control failsafe | blocheaza stari conflictuale |
| broker mqtt mtls | mesagerie | broker | primeste si distribuie mesaje doar de la dispozitive certificate |
| validare hmac | mesagerie | integritate | verifica hash-based message authentication code si respinge mesaje falsificate |
| vpn teren | infrastructura | tunel securizat | nu permite conectarea directa a senzorilor din internet |
| validare senzori | business | validare | verifica limite, redundanta, calibrare si incredere |
| firewall edge si nginx | infrastructura | perimetru | limiteaza si ruteaza traficul extern |
| firewall intern si firewall iot | infrastructura | segmentare | previne accesul lateral |
| simulator iot | infrastructura | generator date | emuleaza nodurile si urgenta |
| prometheus | infrastructura | metrici | colecteaza date fara informatii personale |
| colector TomTom server-side | infrastructura | integrare externa | interogheaza periodic API-ul fara expunerea cheii |
| validare provenienta si schema | infrastructura | control integritate | verifica provider, zona, timestamp si valori numerice |
| sqlite snapshot-uri | infrastructura | stocare locala | pastreaza datele colectate pentru refresh si agregari |
