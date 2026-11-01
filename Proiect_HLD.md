# arhitectura tehnica si low-level design - mvp1

sistem: smartflow urban grid, sisteme cooperative inteligente de transport
(c-its) si supervisory control and data acquisition (scada)  
versiune: 5.1.0
mediu curent: windows, node.js si server local static
mediu planificat: docker compose pe statia hp z6
diagrama arhitecturii tinta: arhitectura_smartflow_finala.drawio
scop: prototip academic izolat, fara comanda asupra infrastructurii reale

## 1. obiective si limite

smartflow urban grid simuleaza un coridor cu patru puncte de control, senzori de trafic,
prioritate pentru vehicule de urgenta si un dispecerat c2. toate comenzile sunt
simulate si trebuie validate inainte de publicare.

prototipul nu controleaza semafoare reale, nu stocheaza imagini, fete sau numere
de inmatriculare si nu foloseste date personale. orice integrare viitoare cu
echipamente reale va necesita o evaluare separata de siguranta, autorizare si
protectie a datelor.

consola finala include o harta OpenStreetMap centrata pe calea bucuresti din
brasov. harta afiseaza patru puncte de control simulate, inclusiv sensul
giratoriu calea bucuresti - bulevardul saturn - strada poienelor. rutele
alternative complete urmeaza bulevardul saturn, strada carpatilor si directia spre
cartierul noua-darste prin strada carpatilor, strada poienelor si strada prunului.
geometria rutelor este
calculata de OSRM pe reteaua reala de strazi. permite configurarea unui volum
de la 0 la 500 de masini. marker-ele, traseul si masinile sunt elemente de
simulare si nu reprezinta comenzi sau masuratori reale.

interfata este servita prin `serve.js`, folosind `npm start`, la
`http://127.0.0.1:4173/`. acest mod pastreaza referer-ul web necesar pentru
tile-urile OpenStreetMap si evita deschiderea directa prin `file://`.

integrarea TomTom Traffic API este server-side: cheia ramane in variabila de
mediu, colectorul interogheaza API-ul prin HTTPS, valideaza raspunsul si il
salveaza in SQLite cu timestamp si hash SHA-256. consola si observabilitatea
citesc doar snapshot-urile locale. utilizatorii simpli, primarul si seful
politiei intra prin browser cu TLS 1.3, JWT cu expirare, autentificare
multifactor pentru rolurile privilegiate, FIDO2 sau TOTP, RBAC si audit.

tehnologiile implementate in prototip sunt html5, css3, javascript, node.js,
npm, leaflet 1.9.4, openstreetmap, osrm si git/github. docker, nginx,
fastapi, mosquitto, vpn teren, mtls operational, hmac operational, jwt, rbac,
prometheus si grafana raman componente planificate sau simulate in interfata.

## 2. topologia serviciilor containerizate

in arhitectura tinta, statia hp z6 va rula urmatoarele servicii. numai proxy-ul
nginx va fi accesibil din exterior; toate celelalte servicii vor fi accesibile
doar in retele docker dedicate. in versiunea curenta, doar serverul local
node.js este pornit efectiv.

```text
                         [client de demonstratie]
                                  |
                         [nginx edge :80/:443]
                    tls, rate limit, audit, rutare
                    /             |              \
                   /              |               \
      [html/css/javascript c2] [fastapi :8000] [grafana :3001]
                                  | \              |
                                  |  \             |
                         [mosquitto :8883]   [prometheus :9090]
                                  |
                         [simulator iot python]
                    4 noduri + ambulanta + senzori
```

### 2.1 retele si expunere

- reteaua `edge` contine doar nginx si endpointurile publice necesare;
- reteaua `app` contine frontendul si backendul; backendul nu publica portul
  8000 pe host;
- reteaua `iot` contine mosquitto si simulatorul; brokerul nu accepta
  conexiuni anonime;
- zona de teren contine senzori in asfalt, senzori montati pe semafoare si
  un controler local pe intersectie; aceste echipamente comunica numai cu
  firewall-ul iot si cu brokerul permis;
- reteaua `observability` contine prometheus si grafana; grafana foloseste
  conturi cu roluri, iar prometheus nu este expus direct;
- porturile de administrare docker, ssh, grafana si prometheus raman inchise
  pe internet;
- containerele ruleaza cu utilizator non-root, filesystem read-only unde este
  posibil si limite explicite de cpu, memorie si procese.

## 3. fluxuri si reguli de comunicatie

1. clientul comunica exclusiv cu nginx prin tls 1.3.
2. nginx aplica antibrute-force pe autentificare, limita de cereri pe ip,
   dimensiune maxima pentru request si timeout-uri finite.
3. frontendul foloseste rest si websocket doar catre fastapi.
4. fastapi valideaza jwt, rolul, expirarea, nonce-ul si integritatea fiecarei
   comenzi inainte de a o publica.
5. simulatorul publica telemetrie mqtt pe topicuri separate pe nod si
   subscrie doar la topicurile necesare.
6. senzorii de asfalt si senzorii montati pe semafoare comunica local cu
   controlerul intersectiei; controlerul aplica interlock-ul si publica prin
   mqtt cu autentificare mutuala tls (mtls) 1.3 numai datele agregate.
7. prometheus colecteaza numai metrici, fara payload-uri de comanda sau date
   personale.

## 4. securitate si integritate

### 4.1 identitate si acces

- roluri distincte: `admin`, `operator` si `viewer`;
- `admin` gestioneaza utilizatori, roluri, configurari si politici si poate
  aproba operatii sensibile;
- `operator` monitorizeaza harta, alertele si traficul si poate porni rerutarea
  sau scenarii aprobate, fara sa schimbe politicile;
- `viewer` are acces numai la harta, metrici si rapoarte si nu poate trimite
  comenzi;
- observabilitatea pentru `viewer` include starea intersectiilor, nivelul de
  trafic, sanatatea senzorilor si recomandari de coordonare, fara drept de
  executie;
- principiul privilegiului minim se aplica atat in api, cat si in grafana,
  mqtt si docker;
- parolele sunt pastrate numai sub forma hash cu un algoritm modern si cost
  configurabil;
- jwt are durata scurta, issuer si audience verificate, iar secretul nu este
  inclus in repository;
- conturile administrative folosesc autentificare multifactor cand mediul
  permite;
- comenzile sensibile necesita confirmare explicita si, pentru override,
  o a doua validare de tip supervizor.

### 4.2 transport si mesaje

- mqtt foloseste autentificare mutuala tls (mtls) 1.3; brokerul verifica
  certificatul unic al fiecarui controler sau senzor autorizat;
- fiecare dispozitiv are certificat individual, cheie privata protejata,
  identitate revocabila si acces limitat prin acl pe topic;
- fiecare mesaj de telemetrie contine `device_id`, `message_id`, `timestamp`,
  `sequence`, `sensor_type`, `value`, `unit`, `calibration_id` si semnatura
  hmac-sha256;
- backendul verifica lantul certificatului, revocarea, acl-ul, semnatura,
  timestamp-ul, secventa, schema si sursa inainte de acceptare;
- mesajele expirate, duplicate, nesemnate, cu certificat necunoscut, cu
  contor de secventa regresiv sau cu schema invalida sunt respinse;
- verificarea semnaturii foloseste comparatie in timp constant;
- cheile sunt injectate prin secrete ale mediului si se pot roti fara
  modificarea codului.

### 4.3 autenticitatea valorilor si detectia bruiajului

mtls demonstreaza identitatea canalului si a dispozitivului, dar nu poate
demonstra singur ca valoarea fizica este adevarata. pentru aceasta, controlerul
local si backendul aplica mai multe controale:

- limite fizice si rate maxime de schimbare pentru fiecare tip de senzor;
- comparatie intre buclele de la 10 m, 50 m, 100 m si 200 m;
- comparatie intre senzori independeti si starea semaforului;
- detectie de valori constante, imposibile sau contradictorii;
- verificarea calibrarii, a versiunii firmware si a starii ups;
- scor de incredere si stare `valid`, `suspect` sau `respins`;
- izolarea automata a dispozitivului suspect si alertarea operatorului;
- pastrarea ultimei valori validate numai pentru afisare, nu pentru comenzi
  noi nevalidate.

un atacator care obtine un certificat de dispozitiv poate trimite mesaje
semnate, de aceea certificatele nu inlocuiesc validarea fizica, redundanta,
calibrarea si monitorizarea comportamentului.

### 4.3 siguranta operationala

- interlock-ul blocheaza verde simultan pe directii conflictuale;
- orice stare nevalida, pierdere de comunicatie sau expirare a comenzii
  revine la o stare locala sigura si observabila;
- override-ul politist are prioritate controlata, durata maxima si jurnal
  obligatoriu;
- modul autonom local continua simularea cu ultima configuratie valida, fara
  a accepta comenzi externe noi pana la restabilirea canalului;
- comenzile nu pot fi aplicate retroactiv si nu pot depasi limitele de timp,
  viteza sau secventa definite pentru nod.

## 5. redundanta si recuperare

- configuratiile docker, nginx, mosquitto, grafana si dashboardurile sunt
  versionate in repository;
- backupul periodic include configuratia, listele de acl, dashboardurile si
  metadatele necesare; se exclud secretele si datele temporare;
- backupurile sunt criptate, verificate prin restore si pastrate cu o copie
  separata de statia hp z6;
- simularea foloseste doua cai logice: canal principal si canal de avarie
  documentat; in mvp1 failover-ul este demonstrat prin oprirea controlata a
  canalului principal;
- healthcheck-urile verifica tls, brokerul, api-ul si colectarea de metrici;
- restart policy, limitele de resurse si ordinea de pornire previn buclele de
  restart si pornirea partiala;
- rto si rpo sunt masurate la m5, cu obiective documentate pentru prototip:
  rto de maximum 5 minute si rpo de maximum 15 minute pentru configuratii.

## 6. observabilitate si audit

se colecteaza metrici fara date personale: latenta api, conexiuni mqtt,
mesaje respinse, erori de autentificare, activari de failover, starea
serviciilor, detectii de incident si timpul de recuperare.

evenimentele de securitate si comenzile administrative contin actorul, rolul,
rezultatul, `message_id`, motivul si timestamp-ul sincronizat. logurile nu
contin tokenuri, parole, chei sau payload-uri sensibile. retention-ul este
limitat si verificat inainte de demonstratia finala.

## 7. legatura cu milestone-urile mvp1

| milestone | rezultat tehnic obligatoriu | criteriu de acceptare |
| :--- | :--- | :--- |
| m0 | arhitectura, matrice senzori, structura repository | sunt definite limitele prototipului, activele, rolurile si riscurile |
| m1 | docker, mosquitto cu mtls, nginx, prometheus, simulator iot | pornirea este reproductibila, certificatul necunoscut, mqtt anonim si hmac invalid sunt respinse |
| m2 | consola c2 si login iam | rbac este aplicat pe api, jwt expirat este respins, erorile nu divulga secrete |
| m3 | rerutare vms, glosa si radar pietoni | pragul de coada de 200 m este testat, iar comenzile conflictuale sunt blocate |
| m4a | evp, interlock si override | exista confirmare si comenzile conflictuale sunt blocate |
| m4b | detectie accident si validare telemetrie | valorile suspecte sunt marcate si dispozitivul este izolat |
| m4c | grafana, audit complet si failover | recuperarea este masurata si jurnalizata |
| m5 | demonstratie finala si raport | sunt prezentate atacul blocat, recuperarea, backupul restaurat si limitele cunoscute |

### 7.1 pachete interne de implementare

pentru livrarea intermediara, m1 si m2 sunt impartite in pachete
demonstrabile:

- m1a: retele docker `edge`, `app`, `iot`, `observability` si firewall-uri cu
  deny implicit;
- m1b: mosquitto cu mtls 1.3, certificate individuale, acl pe topic si
  simulator pentru senzorii din asfalt si de pe semafoare;
- m2a: fastapi, jwt, rbac, verificarea dispozitivului si audit;
- m2b: consola c2 finala cu starea serviciilor si alerte.

m4 este impartit intern in m4a, m4b si m4c pentru a evita un singur
milestone supraincarcat. interfata finala `index.html` este folosita pentru
prezentare, iar `test.html` contine scenarii izolate de validare. dupa
implementarea api-ului, aceleasi controale vor apela endpointurile reale fara
schimbarea fluxurilor vizuale.

## 8. scenarii obligatorii de test

1. autentificari repetate: nginx limiteaza cererile si api-ul nu dezvaluie
   daca utilizatorul exista;
2. mesaj mqtt fara mtls, certificat necunoscut, acl sau hmac: mesajul este
   respins si auditat;
3. comanda cu timestamp vechi sau `message_id` duplicat: comanda este
   respinsa fara efect secundar;
4. cerere de verde conflictuala: interlock-ul o blocheaza;
5. oprire controlata a canalului principal: sistemul trece in mod local,
   raporteaza incidentul si revine dupa reconectare;
6. restaurare backup: configuratia revine intr-un mediu curat, fara secrete
   hardcodate;
7. acces cu rol insuficient: api-ul raspunde cu eroare generica si scrie
   evenimentul in audit.
8. senzor cu valoare imposibila sau discordanta: valoarea este marcata
   suspecta, dispozitivul este izolat si operatorul este alertat;

## 9. decizii pentru etapele urmatoare

mvp2 va adauga noduri, senzori de mediu si politici de eco-gating numai dupa
validarea interlock-ului si a jurnalului din mvp1. mvp3 poate introduce
predictie si integrare cu transportul public doar dupa anonimizare,
monitorizarea calitatii datelor, testarea modelelor si definirea unui mod
de revenire la reguli deterministe.
