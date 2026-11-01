# architecture diagram

diagrama prezinta arhitectura smartflow urban grid, segmentarea retelelor,
firewall-urile, protocoalele de transport si canalul de avarie. fisierele
editabile si imaginea svg sunt disponibile in radacina proiectului.

## application architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
~~~mermaid
flowchart TD
    subgraph External["zona externa"]
        Browser["client de demonstratie"]
    end
    subgraph Edge["zona edge"]
        FirewallEdge["firewall edge"]
        Nginx["nginx reverse proxy"]
    end
    subgraph App["zona aplicatie"]
        FirewallApp["firewall intern"]
        C2["html css javascript c2"]
        Api["fastapi api"]
        Map["leaflet openstreetmap osrm"]
    end
    subgraph Iot["zona internet of things"]
        FirewallIot["firewall iot"]
        Mqtt["mosquitto mqtt mtls"]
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
    end

    Browser -->|"https tls 1.3"| FirewallEdge
    FirewallEdge -->|"80 si 443 filtrate"| Nginx
    Nginx -->|"trafic intern"| FirewallApp
    FirewallApp -->|"rest si websocket"| C2
    C2 -->|"api cu rbac"| Api
    C2 -->|"harta si rerutare pe strazi"| Map
    Api -->|"mqtt tls 1.3 si hmac"| FirewallIot
    FirewallIot -->|"acl pe topic"| Mqtt
    Simulator -->|"telemetrie mqtt mtls 1.3"| Mqtt
    RoadSensors -->|"cablu local"| LocalController
    LightSensors -->|"cablu local"| LocalController
    LocalController -->|"mqtt mtls 1.3 si hmac"| FirewallIot
    Api -->|"metrici"| Prometheus
    Grafana -->|"promql intern"| Prometheus
    Simulator -.->|"canal de avarie si mod local"| Api
~~~

### technology stack summary

| strat | tehnologie | versiune | scop |
| :--- | :--- | :--- | :--- |
| edge | nginx reverse proxy | stabila | tls, rate limit si filtrare |
| aplicatie | html5 css3 javascript | implementat | consola de comanda si control |
| harta | leaflet 1.9.4 si openstreetmap | implementat | harta interactiva si tile-uri |
| rutare | osrm | implementat | geometrie reala pe reteaua de strazi |
| aplicatie | fastapi | planificat | api, autorizare si interlock |
| mesaje | mosquitto mqtt cu mtls | planificat | telemetrie si comenzi de la dispozitive autorizate |
| simulator | javascript in browser | simulat | trafic, senzori si scenarii m4 |
| observabilitate | prometheus si grafana | planificat | metrici si panouri |
| securitate | mtls 1.3, certificate, hmac-sha256 si rbac | simulat/documentat | identitate, integritate si control acces |
| runtime | node.js si npm | implementat | server static local si pornire |

### data storage and external services

prototipul curent foloseste browserul, node.js, leaflet, tile-uri
openstreetmap si osrm pentru harta si rerutare. nu exista baze de date si nu
se colecteaza informatii personale. brokerul mqtt, fastapi, prometheus,
grafana si certificatele mtls sunt componente ale arhitecturii tinta si nu
sunt pornite in versiunea curenta.

### key architectural decisions

- segmentarea edge, aplicatie, internet of things si observabilitate limiteaza
  deplasarea laterala dupa compromiterea unui client sau a unei conexiuni;
- firewall-urile aplica reguli de tip deny implicit, iar accesul este permis
  numai pe protocoale si directii definite;
- interlock-ul si modul local sigur previn aplicarea unei comenzi invalide
  atunci cand api-ul, brokerul sau canalul principal nu este disponibil.
- mtls autentifica dispozitivul, iar validarea fizica, redundanta si calibrarea
  reduc riscul ca un dispozitiv autorizat sa transmita valori falsificate.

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
    subgraph Messaging["mesagerie"]
        cMqtt["broker mqtt mtls"]
        cHmac["validare hmac"]
    end
    subgraph Infrastructure["infrastructura"]
        cEdge["firewall edge si nginx"]
        cNetwork["firewall intern si firewall iot"]
        cRoad["senzori in asfalt"]
        cLights["senzori pe semafoare"]
        cLocal["controler local intersectie"]
        cSimulator["simulator iot"]
        cMetrics["prometheus"]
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
    cSimulator -->|"telemetrie"| cNetwork
    cNetwork -->|"acl topic"| cMqtt
    cRoad -->|"date locale"| cLocal
    cLights -->|"stare si ups"| cLocal
    cLocal -->|"mqtt mtls si hmac"| cNetwork
    cApi -->|"metrici"| cMetrics
    cGrafana -->|"promql"| cMetrics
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
| broker mqtt mtls | mesagerie | broker | distribuie mesaje doar de la dispozitive certificate |
| validare hmac | mesagerie | integritate | respinge mesaje falsificate sau reluate |
| validare senzori | business | validare | verifica limite, redundanta, calibrare si incredere |
| firewall edge si nginx | infrastructura | perimetru | limiteaza si ruteaza traficul extern |
| firewall intern si firewall iot | infrastructura | segmentare | previne accesul lateral |
| simulator iot | infrastructura | generator date | emuleaza nodurile si urgenta |
| prometheus | infrastructura | metrici | colecteaza date fara informatii personale |
