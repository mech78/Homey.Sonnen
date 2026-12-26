# Sonnen

Stödjer sonnenBatterie - Time of Use (ToU), prognosbaserad laddning och mycket
mer

## Enheter

Alla enheter paras med samma batteri och kan kombineras fritt; batterienheten
pollar batteriet, mätarenheterna följer dess data:

- **sonnenBatterie** — batteriet: laddningsnivå, laddnings- och
  urladdningseffekt samt -status, kapacitet, energimätare, driftläge,
  reservbuffert, Time-of-Use-planering och prognosbaserad laddning.
- **sonnenBatterie EMS** — energystyrning: styr laddning och urladdning via en
  måleffekt (reglage, flöden, EMS-appar) och spegla batteriets laddningsnivå,
  effekt och energimätare (kräver Homey >= 13.6.0).
- **sonnenBatterie Nät** — inmatning till nätet och nätförbrukning: aktuella,
  dagliga, topp- och kumulativa värden.
- **sonnenBatterie Hushåll** — hushållsförbrukning: aktuella, dagliga, topp- och
  kumulativa värden, samt egenförsörjning.
- **sonnenBatterie Solpanel** — solenergi: aktuella, dagliga, topp- och
  kumulativa värden, samt egenförbrukning.
