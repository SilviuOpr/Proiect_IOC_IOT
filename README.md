# smartflow urban grid

prototip academic pentru monitorizarea si controlul unui coridor urban cu senzori, trafic simulat, securitate si scenarii de failover.

arhitectura tinta completa este disponibila in [arhitectura_smartflow_finala.drawio](./arhitectura_smartflow_finala.drawio), iar versiunea simplificata in [arhitectura_smartflow.drawio](./arhitectura_smartflow.drawio). diagrama finala foloseste un canvas extins pentru zoom si zone separate pentru legenda, tehnologii, docker, servicii externe si roluri. diagramele includ docker compose, vpn pentru teren, firewall-uri, mosquitto, hmac, api, observabilitate, TomTom si autentificarea utilizatorilor.

## roluri utilizatori

| rol | permisiuni |
|---|---|
| `admin` | gestioneaza utilizatori, roluri, configurari si politici; poate aproba operatii sensibile |
| `operator` | monitorizeaza harta, alertele si traficul; poate porni rerutarea si scenarii aprobate |
| `viewer` | vizualizeaza harta, metricile si rapoartele; nu poate trimite comenzi |

rolurile urmeaza principiul privilegiului minim si vor fi aplicate prin
autentificare cu json web token (jwt) si control de acces bazat pe roluri
(rbac) in api.

## statut fata de milestone-uri

| milestone | statut | ce este demonstrabil acum | ce lipseste pentru acceptarea completa |
|---|---|---|---|
| m0 | finalizat | arhitectura, riscuri, senzori, segmentare si documentatie | validare formala finala a livrabilului |
| m1 | aproape finalizat | Docker Compose, nginx, Mosquitto cu mTLS, simulator IoT, Prometheus, metrici si healthcheck-uri | test CA necunoscuta si inchidere formala |
| m2 | implementat local, validare finala in curs | consola C2, login, token HS256, RBAC, status si audit persistent | management utilizatori, hardening JWT si teste end-to-end extinse |
| m3 | partial demonstrativ | rerutare OSRM pe traseele configurate | VMS real, glosa, radar pietoni si prag de 200 m end-to-end |
| m4a | demonstratie frontend | EVP, interlock si override simulate | comenzi backend reale, confirmare si jurnal persistent |
| m4b | demonstratie frontend | accident si izolare senzor suspect simulate | validare telemetrie reala, redundanta si izolarea dispozitivului |
| m4c | demonstratie frontend | failover logic si jurnal local simulate | Grafana, metrici, audit persistent si masurare RTO/RPO |
| m5 | nepornit | scenariile pot fi prezentate vizual | stiva completa, atac blocat end-to-end, backup restore si raport final |

concluzie: proiectul este acum un prototip frontend demonstrabil, cu partea
de harta si rerutare reala prin OSRM si o stiva IoT locala operationala pentru
M1. M1 este aproape inchis, iar urmatorul pas cu cea mai mare valoare este
M2a: API real, login, JWT, RBAC si audit persistent.

## cerinte

- windows
- node.js instalat
- npm disponibil in terminal
- conexiune la internet pentru harta openstreetmap si biblioteca leaflet

nu sunt necesare pachete npm externe. serverul local foloseste doar modulele incluse in node.js.

## pornirea aplicatiei

deschide powershell in directorul proiectului:

```powershell
cd C:\Users\Silviu\Desktop\DezvJocuriUnity\Git\Proiect_IOC_IOT
npm start
```

daca portul `4173` este deja ocupat de un server vechi, porneste aplicatia pe
un port liber si deschide exact acel port in browser:

```powershell
$env:PORT="4178"
$env:TOMTOM_TRAFFIC_API_KEY="cheia-ta-locala"
npm start
```

apoi foloseste `http://127.0.0.1:4178/`. pagina si endpointurile TomTom trebuie
sa provina din acelasi server; altfel browserul poate afisa `failed to fetch`
sau `404`.

serverul porneste implicit la:

```text
http://127.0.0.1:4173/
```

deschide adresa in browser. nu deschide `index.html` direct prin `file://`, deoarece tile-urile openstreetmap pot fi blocate fara un referer web valid.

pentru oprirea serverului, revino in fereastra powershell si apasa `ctrl+c`.

### schimbarea portului

daca portul implicit este ocupat, seteaza variabila `port` inainte de pornire:

```powershell
$env:PORT=5000
npm start
```

aplicatia va fi disponibila la `http://127.0.0.1:5000/`.

### pornire prin Docker Compose

Pachetul M1a include un container pentru serverul Node si un proxy nginx pe o
retea edge separata. containerul aplicatiei nu publica portul pe host, iar
nginx expune doar `127.0.0.1:8080`. imaginea ruleaza non-root, cu filesystem
read-only, capabilitati eliminate si un volum separat pentru cache-ul SQLite.

```powershell
docker compose up --build
```

aplicatia este disponibila la `http://127.0.0.1:8080/`. verifica starea
containerelor cu:

```powershell
docker compose ps
Invoke-WebRequest http://127.0.0.1:8080/healthz -UseBasicParsing
```

oprirea pastrand datele SQLite:

```powershell
docker compose down
```

Pachetul M1b include acum Mosquitto cu mTLS, certificate de dezvoltare si
simulatorul IoT. genereaza certificatele o singura data in PowerShell:

```powershell
.\scripts\generate-dev-certs.ps1
docker compose up --build -d
docker compose ps
```

certificatele sunt ignorate de Git si raman doar in directorul local `certs`.
brokerul asculta numai in reteaua Docker interna, pe portul TLS 8883; nu
publica portul MQTT pe host. simulatorul ruleaza non-root si publica
telemetrie HMAC pe topicul autorizat.

testele negative M1b pot fi rulate cu stack-ul pornit:

```powershell
.\scripts\test-m1b-security.ps1
```

scriptul verifica respingerea conexiunilor anonime, ACL-ul pentru topicuri si
detectia unui HMAC invalid dupa modificarea payload-ului.

### Prometheus si dashboard-ul live

Prometheus ruleaza pe reteaua interna `observability` si colecteaza
`app:4173/metrics` la fiecare 15 secunde. Dashboard-ul este accesibil local
prin proxy-ul nginx:

```text
http://127.0.0.1:8080/prometheus/
```

In Prometheus poti cauta metrica:

```text
smartflow_http_requests_total
```

Portul Prometheus nu este publicat direct pe host si nu este expus pe internet.

### Metrici MQTT si dashboard live

Prometheus colecteaza acum si metricile simulatorului IoT: telemetrii semnate
publicate, erori de publicare, starea conexiunii mTLS si ultima publicare.
Aplicatia expune si rezultatul colectarilor TomTom. Pentru dashboard-ul
tehnic foloseste ruta locala:

```text
http://127.0.0.1:8080/prometheus/
```

Pagina [observabilitate.html](./observabilitate.html) afiseaza suplimentar un
card cu metricile runtime citite live. Endpoints-urile interne nu sunt
publicate direct pe host.

### Autentificare M2

Autentificarea este configurabila numai prin variabile de mediu. Exemplul
foloseste un digest SHA-256 al parolei, nu parola in clar:

```powershell
$env:AUTH_JWT_SECRET="secret-local-lung"
$env:AUTH_USERS_JSON='{"operator":{"passwordSha256":"digest-sha256","role":"operator"}}'
```

Fluxul API este:

- `POST /api/auth/login` cu `{ "username": "...", "password": "..." }`;
- `GET /api/auth/me` cu header `Authorization: Bearer ...`;
- `GET /api/c2/status` pentru rolul `admin`, `operator` sau `viewer`.

Tokenul expira dupa 15 minute. Daca utilizatorii nu sunt configurati,
autentificarea raspunde explicit cu `503`; nu exista utilizator implicit.
Utilizatorii si evenimentele de autentificare sunt persistate in SQLite-ul
volumului `smartflow-data`, iar consola C2 pastreaza tokenul doar in
`sessionStorage`.

pentru oprirea completa:

```powershell
docker compose down
```

nu folosi certificate de dezvoltare in productie; acestea trebuie inlocuite
cu certificate emise de o autoritate controlata si cu rotire/revocare.

## utilizarea interfetei principale

pagina principala este disponibila la `/` sau `/index.html` si include:

- harta coridorului pilot din brasov;
- patru puncte de control simulate pe calea bucuresti, dintre care unul este
  sensul giratoriu calea bucuresti - bulevardul saturn - strada poienelor;
- trasee alternative complete pe bulevardul saturn, strada carpatilor si spre
  cartierul noua-darste;
- selectarea numarului de masini intre 0 si 500;
- afisarea traficului simulat pe harta;
- statusul segmentelor de retea;
- identitatea si autorizarea dispozitivelor;
- jurnal operational;
- scenarii de demonstratie pentru milestone-ul m4.

pagina de observabilitate este disponibila la `/observabilitate.html` si
combina carduri demonstrative cu metrici runtime reale citite din `/metrics`.
Valorile fictive sunt marcate explicit, iar metricile reale nu contin payload-uri
sau date personale.

pagina include si starea simulata a celor patru puncte de control, nivelul de
trafic, starea semafoarelor, sanatatea senzorilor si recomandari pentru
coordonarea in teren. un utilizator `viewer`, precum un primar, poate vedea
situatia orasului si prioritatile, dar nu poate trimite comenzi. executarea
rerutarii sau trimiterea agentilor ramane la operatori autorizati si este
auditata.

## laborator TomTom

pagina separata `/tomtom.html` interogheaza TomTom Traffic Flow pentru
segmentele pilot, daca serverul este pornit cu `TOMTOM_TRAFFIC_API_KEY`. cheia nu este
scrisa in fisiere si nu este trimisa in browser. configurarea locala se face
in PowerShell:

```powershell
$env:TOMTOM_TRAFFIC_API_KEY="cheia-ta-locala"
npm start
```

pagina arata viteza curenta, viteza libera, timpul segmentului si un nivel de
congestie calculat demonstrativ. Traffic Flow este live; pentru profiluri
istorice pe zile si ore trebuie folosit Traffic Stats sau Historical Traffic
Volumes, cu acces TomTom MOVE si licenta corespunzatoare.

in consola principala, butonul `incarca TomTom` afiseaza separat starea live a
zonei Astra. dupa incarcare poti introduce manual `351`, `400` sau `500` in
selectorul de masini; TomTom ramane sursa live de viteza si congestie, iar
numarul de masini ramane simulare locala pentru testarea rutelor alternative.
cele doua surse nu sunt amestecate si nu se pretinde ca TomTom a furnizat
numarul simulat de masini.

### conectarea initiala la TomTom

1. deschide [TomTom Traffic API](https://developer.tomtom.com/traffic-api)
   si creeaza sau acceseaza contul TomTom MOVE.
2. activeaza serviciul Traffic API / Traffic Flow si accepta conditiile
   afisate de TomTom.
3. copiaza API key-ul din portalul MOVE. cheia este secreta; nu o salva in
   repository, nu o pune in `index.html` si nu o trimite in chat.
4. deschide un PowerShell nou si porneste serverul cu cheia setata doar pentru
   sesiunea curenta:

```powershell
cd C:\Users\Silviu\Desktop\DezvJocuriUnity\Git\Proiect_IOC_IOT
$env:TOMTOM_TRAFFIC_API_KEY="cheia-copiata-din-portal"
npm start
```

5. verifica mai intai ca serverul vede configurarea, fara sa afisezi cheia:

```powershell
Invoke-WebRequest http://127.0.0.1:4173/api/tomtom/status -UseBasicParsing
```

raspunsul asteptat este:

```json
{"provider":"tomtom","configured":true}
```

6. deschide `http://127.0.0.1:4173/tomtom.html`, selecteaza o zona si apasa
   `incarca date TomTom`.
7. pentru un test direct al unei zone:

```powershell
Invoke-WebRequest "http://127.0.0.1:4173/api/tomtom/flow?zone=astra" -UseBasicParsing
```

zonele disponibile sunt `astra`, `giratoriu`, `astraSud` si `zizin`.
serverul transforma coordonata zonei in cerere TomTom Flow Segment Data si
returneaza doar raspunsul necesar interfetei. daca cheia lipseste, endpointul
raspunde controlat cu `503`; daca TomTom respinge cererea, eroarea este
afisata fara a expune cheia.

pentru securitate, inchide PowerShell dupa test sau elimina cheia din sesiune:

```powershell
Remove-Item Env:TOMTOM_TRAFFIC_API_KEY -ErrorAction SilentlyContinue
Remove-Item Env:TOMTOM_API_KEY -ErrorAction SilentlyContinue
```

pentru compatibilitate cu configurari mai vechi, serverul accepta inca si
`TOMTOM_API_KEY`, dar pentru Traffic API este recomandata variabila explicita
`TOMTOM_TRAFFIC_API_KEY`.

Traffic Flow furnizeaza date live. interogari istorice de tipul luni la
08:00 sau vineri la 17:00 necesita acces separat la Traffic Stats ori
Historical Traffic Volumes.

### colectare in fundal si cache local

serverul interogheaza TomTom in fundal, salveaza snapshot-urile in
`data/tomtom.sqlite` si pagina citeste ultimul rezultat din cache. refresh-ul
paginii nu mai consuma o interogare TomTom. implicit, colectorul ruleaza la
fiecare 5 minute pentru cele patru zone; intervalul poate fi schimbat fara
modificarea codului:

colectorul foloseste SQLite inclus in Node.js si necesita Node.js `22.5.0` sau
mai nou.

```powershell
$env:TOMTOM_COLLECTOR_INTERVAL_MS="300000"
npm start
```

endpointurile sunt:

- `/api/tomtom/flow?zone=astra` - ultimul snapshot salvat local;
- `/api/tomtom/history?zone=astra&days=30` - agregari orare din SQLite;
- `/api/tomtom/status` - configurare si intervalul colectorului.

Traffic Stats este un produs istoric separat. documentatia oficiala descrie
analiza pe ruta, analiza pe arie si Traffic Volume, dar Traffic Volume
functioneaza prin job asincron si poate necesita trial sau acces MOVE separat.
nu pornesc automat joburi istorice de o luna cu cheia Traffic API, deoarece
aceasta ar putea sa nu aiba produsul Traffic Stats activ si ar putea crea joburi
cu consum sau limite de cont. dupa confirmarea accesului, se poate adauga un
import controlat si carduri pentru luni la 08:00, vineri la 17:00, viteza
medie, timp de calatorie si volum estimat.

selectorul de masini modifica indicatorii si densitatea vizuala a traficului. pentru performanta, harta afiseaza cel mult 80 de markere, chiar daca valoarea simulata poate ajunge la 500.

la peste 350 de masini, coridorul principal de pe calea bucuresti intra in congestie. harta afiseaza trasee alternative complete pe bulevardul saturn, strada carpatilor si spre cartierul noua-darste prin strada carpatilor, strada poienelor si strada prunului, fiecare calculat de la intrarea coridorului pana la destinatia sa. o parte dintre vehicule este redirectionata vizual pe aceste trasee. liniile sunt geometria reala returnata de motorul OSRM, iar vehiculele nu mai primesc offset artificial fata de strada. linia rosie reprezinta vehiculele ramase pe calea bucuresti aglomerata.

## centrul de testare

pagina separata de testare este disponibila la:

```text
http://127.0.0.1:4173/test.html
```

aceasta pagina permite verificarea demonstrativa a:

- certificatelor si autentificarii mutuale tls;
- hmac si integritatii mesajelor;
- protectiei impotriva mesajelor replay;
- limitelor si plauzibilitatii valorilor senzorilor;
- controlului accesului bazat pe roluri;
- evp;
- interlock;
- override;
- detectiei unui accident;
- izolarii unui senzor suspect;
- failover;
- respingerii si auditarii unui mesaj invalid.

## rutare pe strazi

interfata foloseste serviciul public OSRM pentru prototip:

```text
https://router.project-osrm.org/route/v1/driving/
```

la incarcarea hartii sunt cerute patru trasee cu geometrie completa: coridorul principal pe calea bucuresti, o ruta completa prin bulevardul saturn, o ruta completa prin strada carpatilor si o ruta completa spre cartierul noua-darste prin strada carpatilor, strada poienelor si strada prunului. punctele de control sunt coordonate preluate din openstreetmap, inclusiv legatura dintre carpatilor si poienelor, si sunt trimise ca waypoints catre OSRM. numai geometria returnata de motor este desenata si folosita pentru pozitionarea vehiculelor. daca serviciul de rutare nu raspunde, aplicatia afiseaza `rutare indisponibila` si nu inventeaza linii de traseu.

serviciul public OSRM este potrivit pentru demonstratie, nu pentru productie sau trafic intens. pentru utilizare reala trebuie instalata o instanta OSRM proprie sau folosit un furnizor cu limite, autentificare si acord de nivel al serviciului.

## scenarii m4 in pagina principala

in sectiunea de control m4, butoanele au urmatoarele roluri:

- `solicita evp` simuleaza un culoar verde pentru un vehicul prioritar;
- `trimite conflict` simuleaza respingerea unei comenzi conflictuale;
- `activeaza override` simuleaza o comanda manuala auditata;
- `blocheaza verde 120 s` simuleaza detectia unui accident;
- `injecteaza valoare falsa` simuleaza izolarea unei valori de senzor suspecte;
- `opreste canalul principal` simuleaza trecerea in mod local sigur;
- `trimite mesaj invalid` simuleaza respingerea unui mesaj care nu trece verificarile de securitate.

rezultatele sunt afisate in status si in jurnalul operational.

## fisiere importante

- `index.html` - interfata principala de operare;
- `test.html` - pagina de testare a scenariilor;
- `serve.js` - server static local fara dependinte;
- `Dockerfile`, `docker-compose.yml` si `nginx/nginx.conf` - profilul containerizat M1a;
- `package.json` - comanda `npm start`;
- `proiect_hld.md` - documentul de arhitectura tehnica;
- `proiect_descriere.md` - descrierea proiectului si milestone-urile;
- `arhitectura_smartflow.drawio` - diagrama editabila;
- `arhitectura_smartflow.svg` - exportul vizual al arhitecturii.

## limitele versiunii curente

versiunea actuala este un prototip frontend. scenariile m4, traficul si datele senzorilor sunt simulate in browser.

nu sunt implementate inca:

- backend real fastapi;
- broker mosquitto operational;
- certificate mtls generate si validate de un serviciu real;
- persistenta intr-o baza de date;
- conectarea la senzori fizici;
- failover real intre servicii;
- brokerul MQTT, certificatele mTLS si simulatorul IoT (pachetul M1b).

aceste elemente sunt descrise in documentele de arhitectura si pot fi adaugate in etapele urmatoare fara schimbarea fluxului principal al interfetei.

## openstreetmap

aplicatia foloseste tile-urile oficiale openstreetmap:

```text
https://tile.openstreetmap.org/{z}/{x}/{y}.png
```

attribution-ul este afisat direct pe harta. pentru utilizare intensiva sau productie trebuie verificata politica de utilizare si, daca este necesar, trebuie folosit un furnizor de tile-uri dedicat.
