# Sonnen

Unterstützt die sonnenBatterie - Time of Use (ToU), Prognose-Laden und vieles mehr

## Geräte

Alle Geräte koppeln sich mit derselben Batterie und lassen sich frei kombinieren;
das Batterie-Gerät fragt die Batterie ab, die Messgeräte folgen dessen Daten:

- **sonnenBatterie** — die Batterie: Ladestand, Lade- und Entladeleistung sowie
  -status, Kapazität, Energiezähler, Betriebsmodus, Backup-Puffer,
  Time-of-Use-Zeitplanung und Prognose-Laden.
- **sonnenBatterie EMS** — Energiesteuerung: Laden und Entladen über eine
  Zielleistung steuern (Slider, Flows, EMS-Apps) und Ladestand, Leistung und
  Energiezähler der Batterie spiegeln (erfordert Homey >= 13.6.0).
- **sonnenBatterie Netz** — Netzeinspeisung und Netzbezug: aktuelle, tägliche,
  Spitzen- und kumulierte Werte.
- **sonnenBatterie Haushalt** — Haushaltsverbrauch: aktuelle, tägliche, Spitzen-
  und kumulierte Werte, zusätzlich Autarkie.
- **sonnenBatterie Solarmodul** — Solarertrag: aktuelle, tägliche, Spitzen- und
  kumulierte Werte, zusätzlich Eigenverbrauch.
