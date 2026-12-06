# Rezumatul proiectului SmartFlow Urban Grid

> Snapshot analizat: 6 decembrie 2026. Starea este dedusa din documentatie, istoricul Git si implementarea curenta din repository.

## Scop

SmartFlow Urban Grid este un prototip academic pentru monitorizarea traficului pe coridorul Calea Bucuresti din Brasov, rerutarea pe trasee alternative si simularea operationala a unor scenarii de siguranta, securitate si failover.

## Ce s-a implementat

- Interfata principală web cu harta pilot, patru puncte de control, statusul retelei, jurnalul operational si roluri demonstrative pentru `admin`, `operator` și `viewer`.
- Rerutare reala pe strazi prin OSRM pentru Calea Bucuresti, Bulevardul Saturn, Strada Carpatilor si ruta spre Noua-Darste. Eroarea OSRM este tratata fara a inventa o geografie alternativa.
- Colectare live TomTom Traffic Flow, cache SQLite, agregari orare, provenienta datelor si endpointuri server-side pentru configuratie si istoric.
- Server Node.js fara dependinte externe npm pentru pagini, API, metrici, autentificare si persistenta.
- Docker Compose cu retele segmentate `edge`, `app`, `iot` și `observability`, nginx, utilizator non-root, sisteme de fisiere read-only si healthcheck-uri.
- Mosquitto 2 cu mTLS obligatoriu pe portul intern TLS 8883, ACL pe topicuri, certificate individuale si conexiuni anonime interzise.
- Simulator IoT care publica telemetrie semnata HMAC-SHA256 si metrici MQTT.
- Prometheus pentru metricile aplicatiei si ale simulatorului. Dashboardul live este accesibil prin nginx.
- Autentificare M2 cu JWT HS256, expirare de 15 minute, roluri RBAC si audit. Utilizatorii si auditul sunt persistati in SQLite.
- Pagini separate pentru observabilitate (`observabilitate.html`) si testarea scenariilor (`test.html`).

## Tehnologii folosite

| Domeniu | Tehnologie |
|---|---|
| Frontend | HTML5, CSS3, JavaScript, Leaflet 1.9.4, OpenStreetMap |
| Rutare si trafic | OSRM public, TomTom Traffic API/Flow Segment Data |
| Backend actual | Node.js 22.5+, module Node nativ, HTTP, Node SQLite |
| IoT | Eclipse Mosquitto 2, MQTT 8883/TLS 1.3, mTLS, ACL, HMAC-SHA256 |
| Acces si securitate | JWT HS256, RBAC, autentificare prin digest SHA-256, nginx |
| Persistenta | SQLite |
| Observabilitate | Prometheus |
| Containere | Docker, Docker Compose |
| Testing | Scripturi PowerShell pentru scenarii negative M1b |
| Documentatie si arhitectura | Markdown, GitHub, SVG si draw.io |

## Starea milestone-urilor

| Milestone | Stare actuala |
|---|---|
| M0 | Finalizat; arhitectura, matricea senzori, riscurile, rolurile și inventarul sunt definite. |
| M1 | Aproape finalizat, aproximativ 90%. Docker, nginx, Mosquitto mTLS, ACL, HMAC, simulatorul si Prometheus sunt implementate. Mai ramane testul explicit cu o CA necunoscuta, extinderea simulatorului cu mai multe tipuri de senzori si inchiderea formala. |
| M2 | Implementat local, aproximativ 80%. Login, JWT, RBAC, status C2 si audit persistent sunt functionale. Mai trebuie managementul utilizatorilor, hardening-ul JWT, revocare/rotire si teste end-to-end extinse. |
| M3 | Partial demonstrativ, aproximativ 30%. Rutarea OSRM exista, dar VMS real, glosa, radar pietoni si pragul de coada de 200 m nu sunt integrate end-to-end. |
| M4 | Doar demonstrativ in frontend, aproximativ 15-25% in functie de sub-pachet. EVP, interlock, override, detectia accidentului, izolarea senzorului si failover-ul nu au inca control backend real sau confirmare persistenta. |
| M5 | Nepornit. Lipsesc integrarea finala, scenariul live complet, atacul end-to-end, backup/restore testat, masurarea recuperarii si raportul final. |

## Ce urmeaza sa fie implementat

1. Inchide M1: testeaza expirarea/revocarea certificatului, o CA necunoscuta si toate tipurile de senzori; documenteaza rezultatele.
2. Finalizeaza M2: administrare utilizatori si parole, varianta JWT robusta, control explicit al comenzilor sensibile, confirmari si audit complet.
3. Conecteaza controalele M3/M4 la backend si MQTT: VMS, glosa, radar, EVP, interlock, override, accident si izolare de dispozitiv.
4. Realizeaza observabilitatea finala: Grafana peste Prometheus, alerte, dashboard de stare, jurnal centralizat si vizualizarea istoricului.
5. Implementeaza failover real: redundanta, backup, restaurare, obiective RTO/RPO masurate si proceduri de recuperare.
6. Foloseste infrastructura OSRM proprie sau autorizata in productie in locul serviciului public.
7. Valideaza dispozitivele reale si datele fizice; adauga certificate si revocare pentru productie, VPN teren, firewall operational si confidențialitate.
8. Pregateste M5: script de demonstratie repetabil, testele negative complete, atac blocat, scenariu de urgenta, restaurare verificata si raport final.

## Pornire rapida

```powershell
npm start
# sau pentru stack-ul complet
docker compose up --build -d
```

Aplicatia este disponibilă local la `http://127.0.0.1:4173/`, iar versiunea Docker/Nginx la `http://127.0.0.1:8080/`.
