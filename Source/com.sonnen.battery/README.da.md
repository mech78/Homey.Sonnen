# Sonnen

Understøtter sonnenBatterie - Time of Use (ToU), prognosebaseret opladning og
meget mere

## Enheder

Alle enheder parrer sig med samme batteri og kan kombineres frit; batterienheden
poller batteriet, måleenhederne følger dets data:

- **sonnenBatterie** — batteriet: opladningstilstand, lade- og afladningseffekt
  samt -status, kapacitet, energimålere, driftstilstand, backup-buffer,
  Time-of-Use-planlægning og prognosebaseret opladning.
- **sonnenBatterie EMS** — energystyring: styr opladning og afladning via en
  måleffekt (slider, flows, EMS-apps) og spejl batteriets opladningstilstand,
  effekt og energimålere (kræver Homey >= 13.6.0).
- **sonnenBatterie Net** — til net og netforbrug: aktuelle, daglige, spids- og
  kumulative værdier.
- **sonnenBatterie Husholdning** — husholdningsforbrug: aktuelle, daglige,
  spids- og kumulative værdier, samt selvforsyning.
- **sonnenBatterie Solcellepanel** — solenergi: aktuelle, daglige, spids- og
  kumulative værdier, samt selvforbrug.
