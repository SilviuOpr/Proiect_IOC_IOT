# propunere proiect: smartflow urban grid

sistem: sisteme cooperative inteligente de transport (c-its) adaptiv de
semaforizare simulata, rerutare dinamica, culoar
verde pentru urgente si dispecerat scada/bi rezilient  
discipline: internet of things (iot) si interfete om-calculator
(ioc/hci)  
student: oprisor silviu-sabin  
data predarii m0: 18 octombrie 2026  
zona pilot: brasov, coridorul calea bucuresti, cu directionari alternative
pe bulevardul saturn si strada carpatilor  
cadru de livrare: mvp1, de la m0 la m5

## 1. rezumat executiv

smartflow urban grid este un prototip academic distribuit pentru simularea
traficului urban si a deciziilor de dispecerizare. sistemul combina senzori
internet of things (iot), o consola de comanda si control (c2) si un panou de
business intelligence (bi), cu prioritati clare pentru siguranta,
integritate, disponibilitate si recuperare.

proiectul are trei piloni:

1. consola de interfata om-calculator (ioc/hci), pentru comanda si control
   (c2): aplica principiul management by exception si
   afiseaza prioritar urgente, blocaje, alerte de securitate si decizii ce
   necesita validare umana;
2. analytics executiv: grafana este componenta planificata pentru debit, viteza,
   timp economisit, incidente, disponibilitate, evenimente respinse si timpul
   de recuperare;
3. simulator internet of things (iot): in prototipul curent, javascript in
   browser emuleaza traficul, patru puncte de control, senzori, vehicule de urgenta,
   ups/blackout si panouri vms; simulatorul iot separat este planificat pentru
   integrarea mqtt.

zona de teren este formata din senzori instalati in asfalt, senzori montati pe
semafoare si cate un controler local pentru fiecare intersectie. senzorii din
asfalt masoara ocuparea si lungimea cozilor, iar senzorii de pe semafoare
raporteaza starea semnalelor, alimentarea ups si activarea override-ului.
controlerul local aplica interlock-ul, poate continua in mod autonom si
transmite telemetria catre brokerul mqtt prin autentificare mutuala tls (mtls)
1.3 si hmac-sha256.

toate echipamentele si semafoarele sunt simulate. prototipul nu trimite
comenzi catre infrastructura reala si nu prelucreaza imagini, fete sau numere
de inmatriculare.

datele externe TomTom Traffic API sunt colectate exclusiv server-side prin
HTTPS, cu cheia tinuta in variabila de mediu. raspunsurile sunt validate,
marcate cu timestamp si hash SHA-256 si salvate in SQLite; browserul citeste
doar cache-ul local. autentificarea utilizatorilor foloseste TLS 1.3, JWT cu
expirare, MFA pentru rolurile privilegiate, FIDO2 sau TOTP, RBAC si audit.

## 2. obiective mvp1 si prioritati de implementare

- demonstrarea unui coridor cu patru puncte de control si telemetrie reproductibila;
- rerutare preventiva prin vms cand coada atinge pragul de 200 m;
- culoar verde evp pentru ambulanta si pompieri, cu confirmare si limita de
  durata;
- detectarea unui vehicul blocat pe verde mai mult de 120 de secunde;
- override controlat pentru politistul din teren, cu jurnal si revenire
  automata;
- autentificare cu roluri, tokenuri jwt cu durata scurta si privilegiu minim;
- autentificare mutuala tls (mtls) 1.3, certificate individuale, acl mqtt,
  hmac-sha256, protectie nginx si audit;
- validare de plauzibilitate, redundanta intre senzori, calibrare si izolare
  automata pentru valori suspecte;
- mod local sigur la pierderea conexiunii si test demonstrabil de failover;
- dashboard grafana alimentat de prometheus, fara date personale.

prototipul actual livreaza consola web, harta cu leaflet si openstreetmap,
rerutare pe strazi prin osrm, server local node.js si scenarii m4 simulate.
implementarea urmatoare se concentreaza pe m1 si m2 reale: infrastructura,
simulatorul mqtt, securitatea transportului, api-ul fastapi, autentificarea
cu roluri si auditul persistent. integrarea cu echipamente reale, validarea
fizica completa a senzorilor si machine learning raman in afara mvp1.

consola finala include o harta OpenStreetMap centrata pe calea bucuresti din
brasov, cu patru puncte de control simulate, inclusiv sensul giratoriu calea
bucuresti - bulevardul saturn - strada poienelor, si posibilitatea de a
configura intre 0 si 500 de masini. la congestie, vehiculele sunt directionate demonstrativ
pe trasee complete calculate de OSRM prin bulevardul saturn, strada carpatilor sau spre
cartierul noua-darste prin strada carpatilor, strada poienelor si strada prunului.
numarul de masini este o intrare de simulare si nu reprezinta trafic real
masurat.

pagina se porneste prin serverul local node cu `npm start` si se acceseaza la
`http://127.0.0.1:4173/`. deschiderea directa prin `file://` nu este folosita,
deoarece tile-urile OpenStreetMap necesita un referer web valid.

## 3. abordare pe etape

### 3.1 mvp1 - demonstrator sigur si rezilient

mvp1 acopera coridorul pilot, automatizarile de baza, consola c2,
observabilitatea si controalele de securitate. fiecare comanda trece prin
validare de schema, rol, semnatura, timestamp, nonce si interlock.

implementarea este impartita intern in pachete mici:

- m1a: docker, retele segmentate, firewall-uri, nginx si healthcheck;
- m1b: mosquitto cu autentificare mutuala tls (mtls), certificate individuale,
  acl, hmac si simulatorul pentru senzori;
- m2a: api fastapi, autentificare jwt, roluri si validarea mesajelor;
- m2b: consola c2 finala, starea nodurilor, alerte si jurnal de audit.

m4 este impartit intern in m4a pentru evp, interlock si override, m4b pentru
detectie accident si validarea senzorilor, respectiv m4c pentru grafana,
audit complet si failover.

modul local continua cu ultima configuratie valida cand api-ul sau brokerul nu
este disponibil. dupa revenire, comenzile vechi nu sunt replay-uite, iar
evenimentul de failover este afisat si jurnalizat.

### 3.2 mvp2 - extindere noduri si mediu

- sensuri giratorii fara semafor cu senzori in inel si avertizare vms;
- roundabout metering numai cu reguli deterministe si limite de siguranta;
- senzori pm2.5, pm10 si zgomot, cu praguri configurabile si audit;
- eco-gating fara colectare de date personale;
- extindere la 15-20 de intersectii dupa verificarea capacitatilor,
  segmentarii si procedurilor de recuperare.

### 3.3 mvp3 - predictie si integrare urbana

- modelarea fluxurilor dintre astra, tractorul, noua si centru;
- predictie cu cel mult 15 minute in avans, comparata cu reguli deterministe;
- integrare cu ratbv numai prin contracte de date documentate si drepturi
  limitate;
- revenire automata la reguli deterministe cand datele sunt incomplete,
  modelul este nesigur sau serviciul predictiv este indisponibil;
- evaluare separata pentru date personale, impact operational si siguranta.

## 4. securitate, redundanta si conformitate

### 4.1 securitate perimetrala

nginx este singurul punct de intrare. foloseste tls 1.3, rate limiting pentru
autentificare, limite de marime, timeout-uri, antibrute-force si loguri fara
secrete. grafana, prometheus, brokerul mqtt, docker si api-ul intern nu sunt
expuse direct pe internet.

### 4.2 identitate si autorizare

rolurile sunt `admin`, `operator` si `viewer`. admin gestioneaza utilizatori,
roluri, configurari si politici; operatorul monitorizeaza harta, alertele si
traficul si poate porni rerutarea aprobata; viewerul poate doar vizualiza
harta, metricile si rapoartele. drepturile sunt verificate la fiecare
endpoint si actiune, nu doar in interfata. actiunile sensibile necesita
confirmare, durata maxima si motiv.
tokenurile expirate, issuerul sau audience gresite si rolurile insuficiente
sunt respinse fara mesaje care pot ajuta un atacator.

### 4.3 integritatea datelor

telemetria si comenzile mqtt circula prin autentificare mutuala tls (mtls) 1.3,
acl pe topic si certificate individuale verificabile. mesajele includ
identitatea dispozitivului, id unic, timestamp, secventa, tipul senzorului,
valoarea, unitatea, identificatorul calibrarii si hmac-sha256. se resping
mesaje nesemnate, expirate, duplicate, cu certificat necunoscut, in afara
schemei sau provenite de la un nod neautorizat.

mtls confirma ca mesajul vine de la un dispozitiv inregistrat, dar nu confirma
ca valoarea fizica este corecta. controlerul local si backendul compara
senzorii redundanti, verifica limitele fizice, rata de schimbare, calibrarea,
starea firmware si sincronizarea. valorile imposibile sau contradictorii sunt
marcate suspecte, nu sunt folosite pentru decizii automate, iar dispozitivul
este izolat si auditul este alertat.

### 4.4 redundanta si continuitate

- configuratiile si dashboardurile sunt versionate;
- backupurile sunt criptate, separate de statia principala si testate prin
  restaurare;
- exista o cale principala si una de avarie pentru demonstratie;
- serviciile au healthcheck, restart policy si limite de resurse;
- sistemul trece in mod local la pierderea legaturii centrale;
- obiectivele mvp1 sunt rto de maximum 5 minute si rpo de maximum 15 minute
  pentru configuratii;
- orice recuperare este vizibila in grafana si in jurnalul de audit.

### 4.5 siguranta si privacy by design

interlock-ul blocheaza secvente conflictuale si comenzile care pot crea verde
simultan pe directii opuse. starea invalida revine la o stare sigura si este
raportata. senzorii transmit doar scalari agregati. nu se colecteaza,
transmit sau stocheaza fete, numere de inmatriculare ori identificatori
personali.

referintele nis2, dora si gdpr sunt folosite ca principii de proiectare pentru
segmentare, rezilienta, audit si minimizarea datelor; prototipul nu pretinde
certificare juridica sau operationala.

## 5. calendarul de livrare pe milestone-uri

| milestone | data limita | punctaj | livrabil si criteriu de acceptare |
| :--- | :--- | :--- | :--- |
| m0 | 18.10.2026 | 2.0 p | propunere, arhitectura c2, matrice senzori, structura repository, inventar de active si riscuri |
| m1 | 01.11.2026 | 1.5 p | docker, mosquitto cu mtls, nginx, prometheus si simulator iot; certificatele necunoscute, conexiunile mqtt anonime, acl si hmac invalid sunt respinse |
| m2 | 08.11.2026 | 1.5 p | consola web c2, management by exception si login iam; jwt si rbac sunt verificate in api |
| m3 | 15.11.2026 | 1.5 p | rerutare vms la coada de 200 m, glosa si radar pietoni; comenzile conflictuale sunt blocate |
| m4a | 22.11.2026 | parte din m4 | evp, interlock si override; comenzile conflictuale sunt blocate |
| m4b | dupa m4a | parte din m4 | detectie accident si validare de plauzibilitate; valorile suspecte sunt izolate |
| m4c | dupa m4b | parte din m4 | grafana, audit complet si failover; recuperarea este masurata |
| m5 | 06/13.12.2026 | 2.0 p | prezentare live pe hp z6; atac blocat, scenariu de urgenta, restaurare backup, recuperare si raport final |

### status curent la 08.11.2026

| milestone | status curent | progres estimat | urmatorul pas |
| :--- | :--- | :---: | :--- |
| m0 | finalizat | 100% | doar validare formala daca este necesara |
| m1 | aproape finalizat | 90% | test CA necunoscut si inchidere formala |
| m2 | implementat local, validare finala in curs | 80% | management utilizatori, hardening JWT si teste end-to-end extinse |
| m3 | partial demonstrativ | 30% | VMS, glosa, radar pietoni si prag de 200 m |
| m4a | demonstratie frontend | 25% | backend EVP, interlock si override cu confirmare |
| m4b | demonstratie frontend | 20% | validare telemetrie, redundanta si izolare reala |
| m4c | demonstratie frontend | 15% | Grafana, audit complet si masurare failover |
| m5 | nepornit | 0% | integrarea finala, atac blocat, restore si raport |

## 6. scenariul demonstratiei finale

1. se porneste stiva dintr-o configuratie curata si se verifica healthcheck-
   urile;
2. simulatorul genereaza trafic normal si consola afiseaza doar exceptiile;
3. coada ajunge la 200 m, iar vms propune rerutarea de pe calea bucuresti
   catre bulevardul saturn sau strada carpatilor;
4. ambulanta solicita evp, iar backendul valideaza rolul, hmac-ul si
   interlock-ul;
5. un mesaj nesemnat si o tentativa repetata de autentificare sunt respinse
   si vizibile in audit;
6. se opreste canalul principal, se confirma modul local si se masoara rto;
7. se restaureaza configuratia din backup si se verifica lipsa secretelor
   hardcodate;
8. se prezinta grafana, limitele prototipului, riscurile ramase si planul
   pentru mvp2 si mvp3.

interfata finala este `index.html`, iar scenariile de verificare sunt in
`test.html`. pagina finala include si simularea operationala m4, iar pagina de
test permite executarea repetata a scenariilor inainte de conectarea api-ului.

## 7. riscuri si masuri

| risc | impact | masura in mvp1 |
| :--- | :--- | :--- |
| compromiterea credentialelor | acces neautorizat | secrete in mediu, rotire, roluri, expirare jwt si audit |
| mesaj mqtt fals sau reluat | comanda incorecta | mtls, certificate individuale, acl, hmac, timestamp, nonce si idempotenta |
| senzor compromis sau dereglat | decizie bazata pe date false | calibrare, limite fizice, senzori redundanti, scor de incredere si izolare |
| pierderea brokerului sau api-ului | indisponibilitate | healthcheck, restart, mod local si failover demonstrat |
| comanda conflictuala | risc operational | interlock, validare de stare si revenire failsafe |
| pierderea configuratiei | recuperare lenta | backup criptat, copie separata si test de restore |
| expunere de date personale | risc gdpr | numai metrici agregate, fara imagini sau identificatori |
| crestere prematura a domeniului | livrare incompleta | mvp1 ramane limitat la patru noduri si criterii masurabile |

## 8. criteriul de succes

mvp1 este considerat reusit daca toate milestone-urile sunt demonstrabile,
stiva poate fi pornita reproductibil, comenzile neautorizate sunt respinse,
interlock-ul previne starile conflictuale, pierderea canalului nu produce o
comanda nesigura, iar backupul poate fi restaurat in timpul limita stabilit.

## 9. jurnal de progres

### 08.11.2026 - m1a: containerizare si edge local

Implementat fara a schimba pornirea locala existenta:

- adaugat `Dockerfile` pentru serverul Node.js, cu imaginea curenta Node 22,
  utilizator non-root si director persistent separat pentru SQLite;
- adaugat `docker-compose.yml` cu servicii separate pentru aplicatie si edge;
- definite retele Docker separate pentru `edge`, `app`, `iot` si
  `observability`, cu retelele interne pregatite pentru pachetele urmatoare;
- adaugat proxy nginx care expune numai `127.0.0.1:8080` si nu publica direct
  portul aplicatiei;
- activate filesystem read-only, `tmpfs`, `cap_drop: ALL` pentru aplicatie,
  `no-new-privileges` si healthcheck-uri pentru aplicatie si edge; nginx
  pastreaza capabilitatile implicite necesare initializarii cache-ului sau
  read-only;
- adaugat endpoint-ul local `/healthz`, validarea metodelor HTTP si headere
  de protectie fara cache si `nosniff`;
- validat serverul direct cu verificare de sintaxa Node.js, healthcheck HTTP,
  servire pagina principala si respingerea metodelor nepermise;
- verificarea efectiva `docker compose config` ramane de executat pe o
  masina cu Docker instalat.

### urmatorul pas

M1b: broker Mosquitto cu TLS mutual, certificate individuale, ACL pe topic,
HMAC pentru mesaje, simulator IoT si teste pentru conexiuni anonime,
certificate necunoscute si mesaje cu integritate invalida.

### 08.11.2026 - m1b: broker MQTT si simulator IoT

Implementat si pornit local:

- Mosquitto 2 cu listener TLS pe portul intern 8883, fara conexiuni anonime;
- CA de dezvoltare si certificate separate pentru broker, simulator si
  validator, generate prin `scripts/generate-dev-certs.ps1`;
- ACL explicit pentru topicul de telemetrie al dispozitivului si topicurile
  validatorului;
- simulator IoT Node.js containerizat, non-root, cu mTLS si HMAC-SHA256;
- secretul HMAC si cheile private sunt pastrate in volume Docker, cu
  permisiuni Linux restrictive; certificatele sursa raman ignorate de Git;
- healthcheck MQTT verificat prin client certificat si TLS hostname
  verification;
- simulatorul a publicat cu succes telemetrie semnata pe topicul autorizat;
- problemele de permisiuni specifice bind-mount-urilor Windows au fost
  rezolvate prin serviciul `cert-init`, fara a expune portul MQTT pe host.

### 08.11.2026 - m1b: teste negative de securitate

Adaugat `scripts/test-m1b-security.ps1`, executat pe stack-ul Compose activ.
Testul confirma ca:

- conexiunea MQTT anonima este respinsa;
- certificatul dispozitivului nu poate subscrie la topicul validatorului;
- modificarea unei valori dupa calcularea HMAC este respinsa de verificarea
  constanta a semnaturii.

Starea M1: M1a si M1b sunt implementate local, inclusiv testele negative
pentru conexiuni anonime, ACL si HMAC. Simulatorul complet cu mai multe tipuri
de senzori ramane de finalizat in cadrul M1.

### 08.11.2026 - m1c: Prometheus si metrici reale

Adaugat serviciul Prometheus in `docker-compose.yml`, pe reteaua interna
`observability`, cu volum persistent, filesystem read-only, capabilitati
eliminate si healthcheck. Prometheus este accesibil doar local pe
`http://127.0.0.1:8080/prometheus/`, prin proxy-ul nginx local.

Serverul Node expune acum `/metrics` in format Prometheus cu uptime si
contorizare HTTP pe ruta si cod de raspuns. Configuratia de scrape este in
`prometheus/prometheus.yml`, cu interval de 15 secunde. Pagina
`observabilitate.html` ramane compatibila cu vederea demonstrativa existenta,
iar Prometheus furnizeaza dashboard-ul tehnic real pentru metricile runtime.

### 08.11.2026 - m1c extins: metrici MQTT si dashboard live

Au fost adaugate metrici runtime pentru simulatorul IoT: telemetrii MQTT
semnate publicate, erori locale de publicare, starea conexiunii brokerului si
timestamp-ul ultimei telemetrii. Prometheus scrapa acum separat aplicatia si
simulatorul, iar pagina `observabilitate.html` afiseaza un card cu valorile
live citite din `/metrics`. Colectorul TomTom expune si numarul de colectari
reusite sau esuate. Dashboard-ul este verificat cu ambele targeturi `up`,
fara publicarea brokerului sau a endpointului simulatorului pe host.

### 08.11.2026 - verificare progres M1-M5

La verificarea calendarului s-a confirmat ca data planificata pentru M2 este
08.11.2026, deci urmatorul obiectiv este trecerea la M2, nu extinderea
suplimentara a M1. M1 este operational aproape complet, dar ramane deschis
testul cu o CA necunoscuta si inchiderea formala. M2 are deja consola C2,
management by exception, statusuri, alerte si audit demonstrativ, dar nu are
inca API FastAPI, login, JWT, RBAC si audit persistent. M3 are rutare OSRM
functionala si trasee demonstrative, fara VMS, glosa, radar pietoni sau pragul
de coada de 200 m implementat end-to-end. M4a-M4c exista doar la nivel de
scenarii frontend, iar M5 nu a inceput.

### 08.11.2026 - m2a: autentificare si RBAC minim

Serverul Node existent include acum un prim flux real M2a, fara dependinte noi:

- `POST /api/auth/login` emite un token HS256 cu expirare de 15 minute;
- utilizatorii sunt configurati prin `AUTH_USERS_JSON`, iar parolele sunt
  comparate prin digest SHA-256 si comparatie in timp constant;
- `GET /api/auth/me` valideaza tokenul Bearer, semnatura si expirarea;
- `GET /api/c2/status` aplica RBAC pentru rolurile `admin`, `operator` si
  `viewer`;
- evenimentele de autentificare si autorizare sunt pastrate temporar in
  jurnalul procesului, fara tokenuri sau parole.

Testarea locala a confirmat acces neautentificat respins, login valid,
identitate validata, acces C2 permis pentru `operator` si parola incorecta
respinsa. Persistenta utilizatorilor si auditului, plus integrarea completa a
consolei C2, raman pentru urmatorul pachet M2.

### 08.11.2026 - m2b: persistenta si integrarea consolei C2

M2 a fost extins fara dependinte noi si fara schimbarea pornirii existente:

- utilizatorii configurati prin `AUTH_USERS_JSON` sunt validati si sincronizati
  in tabela SQLite `auth_users`; parolele raman doar ca digest SHA-256;
- evenimentele de login si autorizare sunt scrise in tabela `auth_audit`, nu
  doar in memoria procesului;
- endpointul `/api/c2/status` raporteaza servicii si numarul persistent de
  evenimente de audit, fiind accesibil numai dupa verificarea JWT si RBAC;
- consola C2 din `index.html` are acum login real, pastreaza tokenul numai in
  `sessionStorage` si incarca statusul protejat dupa autentificare;
- credentialele nu sunt incluse in repository, iar lipsa configurarii produce
  raspuns explicit `503`.

Testarea locala a confirmat login valid, `/api/auth/me`, acces C2 autorizat,
audit persistent si pastrarea stack-ului Compose functional. M2 este estimat
la 80%; mai raman administrarea utilizatorilor, hardening JWT si teste
end-to-end extinse.
