Spécification fonctionnelle MVP
Web app de comparaison du coût de recharge pour grands trajets en véhicule électrique
Nom du projet : MonPleinElec
Type de produit : Web app grand public
Périmètre géographique MVP : France
Version document : MVP v1
Objectif : cadrage fonctionnel exploitable par un développeur, un designer produit ou un chef de projet.

1. Résumé exécutif
L’application vise à aider un conducteur de véhicule électrique à préparer un grand trajet en France en comparant le coût total de recharge selon les opérateurs disponibles sur le trajet, avec ou sans abonnement.
Contrairement à un planificateur classique de recharge qui cherche surtout à trouver où s’arrêter, l’application se positionne comme un outil d’aide à la décision économique :
“Pour mon trajet aller-retour, quels opérateurs ou abonnements dois-je choisir pour payer le moins cher, tout en conservant un temps de trajet acceptable ?”
Le MVP devra permettre à l’utilisateur de :
choisir un trajet en France ;
choisir un modèle précis de véhicule électrique ;
simuler un aller simple ou un aller-retour ;
comparer plusieurs stratégies de recharge ;
identifier jusqu’à deux opérateurs recommandés ;
visualiser un scénario sans abonnement ;
comparer le coût et le temps avec une voiture thermique.
L’API de OpenData Réseaux-Energies (ODRE) sera utilisée comme source principale pour localiser les bornes de recharge publiques et leurs caractéristiques statiques. Cette base consolidée a vocation à regrouper les points de recharge en France et fournit notamment des informations de localisation et de caractéristiques techniques.


2. Objectifs produit
## 2.1 Objectif principal
Permettre à un utilisateur grand public de connaître rapidement le coût estimé d’un grand trajet en véhicule électrique, en tenant compte :
du véhicule utilisé ;
de sa consommation ;
de sa capacité de batterie ;
de sa courbe de charge ;
des bornes DC disponibles sur le trajet ;
des tarifs des opérateurs ;
des abonnements utiles au trajet ;
du coût complet aller-retour.

## 2.2 Objectifs secondaires
L’application doit également permettre de :
comparer un scénario avec abonnement et un scénario sans abonnement ;
recommander jusqu’à deux opérateurs à privilégier ;
accepter les bornes hors autoroute si elles permettent de réduire le coût ;
limiter les détours à un maximum de 5 minutes ;
ne retenir que les bornes DC d’au moins 100 kW ;
afficher le temps de trajet sans recharge comme référence ;
afficher une comparaison avec une voiture thermique.


3. Positionnement fonctionnel
## 3.1 Ce que l’application est
L’application est un :
comparateur de coût de recharge ;
outil de préparation de trajet ;
assistant de choix d’abonnement ;
simulateur économique pour longs trajets VE.

## 3.2 Ce que l’application n’est pas dans le MVP
Le MVP n’est pas :
une application de navigation temps réel ;
un système de réservation de borne ;
un outil de paiement ;
une application mobile native ;
un outil de gestion de flotte ;
un outil de suivi de disponibilité en temps réel.
Le MVP ne devra donc pas dépendre de la disponibilité temps réel des bornes de charge sauf si cette information est disponible avec l’API de OpenData Réseaux-Energies (ODRE).


4. Cible utilisateur
## 4.1 Cible principale
Conducteur particulier de véhicule électrique préparant un long trajet en France.
Exemples :
départ en vacances ;
week-end prolongé ;
trajet familial ;
trajet domicile-lieu de vacances ;
achat ponctuel d’un abonnement recharge pour un trajet donné.

## 4.2 Problème utilisateur
L’utilisateur sait généralement :
d’où il part ;
où il va ;
quel véhicule il utilise.
Mais il ne sait pas facilement :
quel opérateur lui coûtera le moins cher ;
si un abonnement vaut le coup pour ce trajet ;
combien de fois il devra recharger ;
combien de temps les recharges ajouteront au trajet ;
si une borne hors autoroute moins chère peut être intéressante ;
quel serait l’écart avec une voiture thermique.

## 4.3 Proposition de valeur
“En quelques secondes, l’utilisateur obtient les meilleurs scénarios économiques pour son trajet VE, avec le coût complet des recharges et des abonnements nécessaires.”


5. Périmètre MVP
## 5.1 Inclus dans le MVP
Le MVP inclut :
saisie d’un point de départ ;
saisie d’une destination ;
choix aller simple ou aller-retour ;
sélection d’un modèle de véhicule ;
niveau de batterie au départ de l’aller ;
niveau de batterie au départ du retour ;
niveau minimal souhaité à l’arrivée ;
calcul distance et temps de route hors recharge ;
filtrage des bornes DC ≥ 100 kW ;
filtrage des bornes avec détour maximal de 5 minutes ;
comparaison de scénarios de recharge ;
recommandation jusqu’à deux opérateurs ;
scénario sans abonnement ;
coût total des abonnements intégré au trajet ;
estimation du temps de recharge ;
comparaison avec voiture thermique.

## 5.2 Exclu du MVP
Le MVP exclut :
disponibilité temps réel des bornes ;
réservation ;
paiement ;
authentification utilisateur ;
historique de trajets ;
profils sauvegardés ;
météo ;
trafic en temps réel ;
coût des péages, sauf ajout ultérieur ;
application mobile native ;
recharge AC ou bornes inférieures à 100 kW ;
recharge à domicile ou au bureau.


6. Hypothèses fonctionnelles validées
## 6.1 Abonnements
L’abonnement est compté dans le coût du trajet.
L’utilisateur n’indique pas s’il possède déjà un abonnement.
L’abonnement mensuel couvre l’aller-retour.
L’app recommande jusqu’à deux opérateurs.
L’app affiche aussi un scénario sans abonnement.

## 6.2 Trajets
L’application peut calculer :
un aller simple ;
un aller-retour.
Pour l’aller, la batterie de départ par défaut est de 100 %.
Pour le retour, la batterie de départ par défaut est de 100 %.
L’utilisateur peut modifier ces deux valeurs.
La recharge à destination n’est pas simulée dans le MVP.
On suppose simplement que le niveau de batterie de départ du retour est celui renseigné par l’utilisateur.

## 6.3 Bornes
Bornes DC uniquement.
Puissance minimale : 100 kW.
Détour maximal : 5 minutes.
Bornes hors autoroute acceptées si elles réduisent le coût.
Les bornes doivent être ouvertes au public.
Connecteurs CCS Combo.

## 6.4 Résultats
L’application doit afficher :
une recommandation principale ;
une alternative, éventuellement avec deux opérateurs ;
un scénario sans abonnement ;
le temps de recharge ;
le temps total VE ;
le coût estimé VE ;
le coût estimé thermique ;
le temps de route estimé thermique.


7. Parcours utilisateur MVP
## 7.1 Parcours nominal
L’utilisateur arrive sur la page d’accueil.
Il saisit son point de départ.
Il saisit sa destination.
Il choisit “aller simple” ou “aller-retour”.
Il sélectionne son modèle de véhicule.
Il conserve ou modifie :
batterie départ aller ;
batterie départ retour ;
batterie minimale à l’arrivée.
Il lance le calcul.
L’application calcule :
le trajet routier ;
la distance ;
le temps route hors recharge ;
les bornes candidates ;
les scénarios opérateurs ;
les coûts ;
les temps de recharge.
L’application affiche les trois scénarios principaux.
L’utilisateur consulte le détail d’un scénario.
L’utilisateur peut comparer avec la référence thermique.


## 7.2 Parcours alternatif : trajet non faisable
Si aucun scénario ne permet de réaliser le trajet avec les contraintes du MVP :
bornes DC ≥ 100 kW ;
détour ≤ 5 minutes ;
opérateurs considérés ;
niveau minimal de batterie ;
alors l’application affiche un message clair :
Aucun scénario fiable n’a été trouvé avec les contraintes actuelles.

Essayez de :
- augmenter le détour maximal ;
- accepter plus d’opérateurs ;
- réduire le niveau minimal de batterie à l’arrivée.
Même si le détour maximal est fixé à 5 minutes dans le MVP, ce message permettra une future évolution vers un réglage utilisateur.


8. Écrans fonctionnels
## 8.1 Écran 1 — Accueil / recherche trajet
Objectif
Permettre à l’utilisateur de définir son trajet et son véhicule.

Champs :
Trajet
Point de départ.
Destination.
Type de trajet :
aller simple ;
aller-retour.

Véhicule
Sélecteur marque.
Sélecteur modèle.
Variante éventuelle.

Batterie
Batterie au départ de l’aller.
Valeur par défaut : 100 %.
Batterie au départ du retour.
Affiché uniquement si aller-retour.
Valeur par défaut : 100 %.
Batterie minimale souhaitée à l’arrivée.
Valeur par défaut recommandée : 15 %.

Paramètres thermiques simplifiés
Pour le MVP, deux possibilités.
Option recommandée :
consommation thermique par défaut : 6,5 L/100 km ;
prix carburant par défaut : 1,85 €/L.
Ces paramètres peuvent être affichés dans une section avancée.

## 8.2 Écran 2 — Chargement / calcul
Objectif
Informer l’utilisateur que l’application calcule les scénarios.
Messages possibles
Calcul de l’itinéraire...
Recherche des bornes DC ≥ 100 kW...
Simulation des arrêts de recharge...
Comparaison des opérateurs et abonnements...
Préparation des résultats...

## 8.3 Écran 3 — Résultats synthétiques
Objectif
Présenter rapidement les trois scénarios principaux.
En-tête
Afficher :
départ ;
destination ;
aller simple ou aller-retour ;
véhicule ;
distance totale ;
temps de route hors recharge ;
batterie départ aller ;
batterie départ retour si applicable.

Exemple :
Paris → Biarritz — Aller-retour
Véhicule : Renault Scenic E-Tech 87 kWh
Distance totale : 1 560 km
Temps route hors recharge : 14 h 45

## 8.4 Bloc scénario recommandé n°1
Afficher :
nom du scénario ;
opérateur principal ;
abonnement recommandé ;
coût total ;
coût recharge ;
coût abonnement ;
nombre d’arrêts ;
temps de recharge ;
temps total VE ;
économie ou écart par rapport au scénario sans abonnement.

Exemple :
Le moins cher — Ionity Passport Power

Coût total : 139,99 €
Recharge : 128,00 €
Abonnement : 11,99 €
Arrêts : 4
Temps de recharge : 1 h 35
Temps total VE : 16 h 20

## 8.5 Bloc scénario recommandé n°2
Ce scénario peut être :
un second opérateur seul ;
une combinaison de deux opérateurs ;
un scénario légèrement plus cher mais plus rapide.

Exemple :
Alternative — Electra + Fastned

Coût total : 143,99 €
Recharge : 134,00 €
Abonnements : 9,99 €
Arrêts : 4
Temps de recharge : 1 h 28
Temps total VE : 16 h 05

## 8.6 Bloc scénario sans abonnement
Ce scénario sert de référence VE sans engagement.
Afficher :
coût total ;
opérateurs utilisés ;
absence d’abonnement ;
nombre d’arrêts ;
temps de recharge ;
temps total VE.

Exemple :
Sans abonnement

Coût total : 161,00 €
Abonnement : 0 €
Réseaux utilisés : Lidl, Electra, TotalEnergies
Arrêts : 5
Temps de recharge : 1 h 55
Temps total VE : 16 h 45

## 8.7 Bloc comparaison thermique
Objectif
Afficher une référence claire avec un véhicule thermique.
Données affichées
temps de trajet estimé ;
coût carburant estimé ;
consommation utilisée ;
prix carburant utilisé ;
écart de coût avec le meilleur scénario VE ;
écart de temps avec le meilleur scénario VE.

Exemple :
Référence voiture thermique

Temps estimé : 14 h 45
Coût carburant estimé : 188 €
Hypothèses : 6,5 L/100 km à 1,85 €/L
Écart avec le meilleur scénario VE :
- coût : VE moins cher de 48 €
- temps : VE plus long de 1 h 35

## 8.8 Écran 4 — Détail d’un scénario
Objectif
Expliquer comment le coût et le temps sont calculés.
Pour chaque arrêt :
nom de la station ;
opérateur ;
localisation ;
puissance disponible ;
détour estimé ;
SOC à l’arrivée ;
SOC au départ ;
énergie ajoutée ;
temps de recharge ;
coût de la recharge ;
abonnement utilisé.

Exemple :
Arrêt 1 — Ionity Orléans

Opérateur : Ionity
Puissance borne : 350 kW
Détour : 3 min
Batterie à l’arrivée : 18 %
Recharge jusqu’à : 68 %
Énergie ajoutée : 38 kWh
Temps estimé : 19 min
Coût : 14,82 €

## 8.9 Carte
MVP
La carte doit afficher :
itinéraire ;
points de recharge retenus ;
éventuellement les bornes candidates proches du trajet ;
distinction visuelle par opérateur.
Non obligatoire mais recommandé
couleur différente pour chaque scénario ;
badge “arrêt recommandé” ;
info-bulle au clic sur une borne.


9. Règles de gestion
## 9.1 Règles générales
RG-001 — Type de bornes
L’application ne retient que les bornes :
DC ;
puissance maximale ≥ 100 kW ;
ouvertes au public ;
compatibles avec le véhicule.

RG-002 — Détour maximal
Une borne est candidate uniquement si le détour estimé est inférieur ou égal à 5 minutes.

RG-003 — Bornes hors autoroute
Les bornes hors autoroute sont acceptées si elles respectent le détour maximal de 5 minutes.

RG-004 — Nombre d’opérateurs
Un scénario recommandé peut utiliser :
un opérateur ;
ou deux opérateurs maximum.
Le scénario sans abonnement peut utiliser plusieurs réseaux sans abonnement, mais il doit être présenté séparément.

RG-005 — Abonnement
Le coût d’un abonnement est compté une seule fois dans le coût total du trajet.
Pour un aller-retour, l’abonnement d’un mois est considéré comme couvrant l’aller et le retour.

RG-006 — Batterie départ
La batterie au départ de l’aller est par défaut de 100 %.
La batterie au départ du retour est par défaut de 100 %.
Ces valeurs sont modifiables par l’utilisateur.

RG-007 — Batterie minimale arrivée
La batterie minimale d’arrivée est par défaut de 15 %.
Elle s’applique :
à l’arrivée finale d’un aller simple ;
à la destination aller ;
au retour au point de départ dans un aller-retour.
Cette valeur est modifiable par l’utilisateur.

RG-008 — Classement des scénarios
Les scénarios sont triés principalement par coût total croissant.
En cas d’écart faible, l’application peut départager selon :
temps total ;
nombre d’arrêts ;
détour total ;
simplicité du scénario.

RG-009 — Charge maximum à une borne
La charge de la batterie à l’arrêt sur une borne ne devra pas dépasser 85 %.


10. Règles de calcul
## 10.1 Énergie nécessaire
Pour un trajet donné :
énergie nécessaire = distance_km_ville × consommation_kWh_100km/100_ville + distance_km_route × consommation_kWh_100km/100_route + distance_km_autoroute × consommation_kWh_100km/100_autoroute
L’appli devra donc estimer les distances parcourues en ville, sur route et autoroute.

## 10.2 Énergie disponible au départ
énergie disponible = capacité batterie utile × SOC départ

Exemple :
batterie utile = 77 kWh
SOC départ = 100 %
énergie disponible = 77 kWh

## 10.3 Énergie minimale d’arrivée
énergie minimale arrivée = capacité utile × SOC minimal arrivée

Exemple :
batterie utile = 77 kWh
SOC minimal = 14 %
énergie minimale arrivée = 11,55 kWh

## 10.4 Besoin de recharge
énergie utilisable = énergie disponible - énergie minimale arrivée
Si l’énergie nécessaire est inférieure ou égale à l’énergie utilisable, aucune recharge n’est nécessaire.

## 10.5 Coût d’une session de recharge
coût session = énergie ajoutée_kWh × prix_kWh

Les frais d’occupation à la minute doivent être prévus dans le modèle de données, même s’ils ne sont pas utilisés dans tous les cas.

## 10.6 Coût total VE
Pour un scénario avec un opérateur :
coût total VE = somme des coûts de recharge + coût abonnement opérateur

Pour un scénario avec deux opérateurs :
coût total VE = somme des coûts de recharge opérateur A + somme des coûts de recharge opérateur B + abonnement opérateur A + abonnement opérateur B

Pour un scénario sans abonnement :
coût total VE = somme des coûts de recharge sans abonnement

## 10.7 Temps de recharge
Le temps de recharge est calculé à partir de la courbe de charge du véhicule et de la puissance maximale de la borne.
Principe :
puissance effective = min(puissance borne, puissance acceptée véhicule au SOC donné)
Le temps est calculé par tranche de SOC.

## 10.8 Temps total VE
temps total VE = temps route hors recharge + temps recharge + temps détour + temps fixe par arrêt
Valeur recommandée :
temps fixe par arrêt = 3 minutes
Ce temps fixe représente le branchement, le lancement de session et les petites manœuvres.

## 10.9 Coût thermique
coût thermique = distance_km × consommation_l_100km / 100 × prix_carburant_litre

Valeurs par défaut proposées :
consommation thermique = 6,5 L/100 km
prix carburant = 1,85 €/L
Ces valeurs pourront être rendues paramétrables.


11. Données nécessaires
## 11.1 Données Bornes de Charge
L’API de OpenData Réseaux-Energies (ODRE) est la source principale envisagée pour les bornes. Elle contient des données statiques relatives à la localisation et aux caractéristiques techniques des stations et points de recharge.

Données à exploiter :
identifiant station ;
identifiant point de charge ;
coordonnées GPS ;
adresse ;
opérateur ;
aménageur ;
puissance maximale ;
type de courant ;
type de connecteur ;
accessibilité ;
horaires éventuels ;
statut statique si disponible.

## 11.2 Données véhicules
Chaque véhicule doit disposer d’un fichier structuré contenant :
marque ;
modèle ;
capacité utile batterie ;
consommation ville ;
consommation route ;
consommation autoroute ;
connecteur DC ;
puissance maximale de recharge ;
courbe de charge.

Exemple de fichier véhicule
```json
{
```json
"id": "renault-scenic-e-tech-87",
```json
"brand": "Renault",
```json
"model": "Scenic E-Tech 87 kWh ",
```json
"battery_useful_kwh": 87,
```json
"dc_connector": "CCS",
```json
"consumption_kwh_100": {
```json
"city": 14.5,
```json
"road": 16.5,
```json
"motorway": 21.0
```json
},
```json
"max_dc_power_kw": 150,
```json
"charging_curve": [
```json
{ "soc": 0, "power_kw": 145 },
```json
{ "soc": 10, "power_kw": 150 },
```json
{ "soc": 20, "power_kw": 150 },
```json
{ "soc": 30, "power_kw": 130 },
```json
{ "soc": 40, "power_kw": 120 },
```json
{ "soc": 50, "power_kw": 110 },
```json
{ "soc": 60, "power_kw": 100 },
```json
{ "soc": 70, "power_kw": 90 },
```json
{ "soc": 80, "power_kw": 55 },
```json
{ "soc": 90, "power_kw": 35 },
```json
{ "soc": 100, "power_kw": 20 }
]
```json
}

## 11.3 Données opérateurs et tarifs
Chaque opérateur doit disposer d’un fichier structuré contenant :
nom opérateur ;
identifiant interne ;
offres sans abonnement ;
offres avec abonnement ;
coût mensuel ;
prix au kWh ;
frais minute éventuels ;
puissance concernée ;
conditions particulières.

Exemple de fichier tarif opérateur
```json
{
```json
"operator_id": "ionity",
```json
"operator_name": "Ionity",
```json
"plans": [
```json
{
```json
"id": "ionity-direct",
```json
"name": "Sans abonnement",
```json
"subscription_cost_eur": 0,
```json
"price_per_kwh_eur": 0.69,
```json
"minute_fee_eur": 0,
```json
"requires_subscription": false,
```json
"dc_min_power_kw": 100
```json
},
```json
{
```json
"id": "ionity-passport-power",
```json
"name": "Passport Power",
```json
"subscription_cost_eur": 11.99,
```json
"price_per_kwh_eur": 0.39,
```json
"minute_fee_eur": 0,
```json
"requires_subscription": true,
```json
"dc_min_power_kw": 100
```json
}
]
```json
}


12. Modèle de données fonctionnel
## 12.1 Entité Vehicle
Champs :
id ;
brand ;
model ;
battery_useful_kwh ;
dc_connector ;
consumption_city ;
consumption_road ;
consumption_motorway ;
max_dc_power_kw.

## 12.2 Entité VehicleChargingCurve
Champs :
vehicle_id ;
soc_percent ;
power_kw.

## 12.3 Entité ChargingStation
Champs :
id ;
source_id ;
name ;
operator_id ;
latitude ;
longitude ;
address ;
city ;
power_max_kw ;
current_type ;
connector_type ;
public_access ;
source ;
last_imported_at.

## 12.4 Entité Operator
Champs :
id ;
name ;
normalized_name ;
website ;
active_in_mvp.

## 12.5 Entité OperatorPricingPlan
Champs :
id ;
operator_id ;
name ;
requires_subscription ;
subscription_cost_eur ;
price_per_kwh_eur ;
minute_fee_eur ;
dc_min_power_kw ;
active_from ;
active_to ;
notes.

## 12.6 Entité RouteScenario
Champs :
id ;
route_id ;
vehicle_id ;
scenario_type ;
operators_used ;
pricing_plans_used ;
energy_recharged_kwh ;
charging_cost_eur ;
subscription_cost_eur ;
total_cost_eur ;
driving_time_minutes ;
charging_time_minutes ;
detour_time_minutes ;
fixed_stop_time_minutes ;
total_time_minutes ;
number_of_stops ;
feasible.

## 12.7 Entité RouteStop
Champs :
scenario_id ;
sequence ;
station_id ;
operator_id ;
arrival_soc ;
departure_soc ;
energy_added_kwh ;
charging_time_minutes ;
charging_cost_eur ;
detour_time_minutes.


13. API fonctionnelles
## 13.1 POST /api/routes/estimate
Objectif
Calculer les scénarios de recharge pour un trajet.
Requête
```json
{
```json
"origin": "Paris",
```json
"destination": "Biarritz",
```json
"trip_type": "round_trip",
```json
"vehicle_id": "renault-scenic-e-tech-87",
```json
"outbound_start_soc": 100,
```json
"return_start_soc": 100,
```json
"arrival_min_soc": 15,
```json
"thermal_consumption_l_100": 6.5,
```json
"fuel_price_eur_l": 1.85
```json
}
Réponse
```json
{
```json
"route_summary": {
```json
"origin": "Paris",
```json
"destination": "Biarritz",
```json
"trip_type": "round_trip",
```json
"distance_km": 1560,
```json
"driving_time_minutes": 885
```json
},
```json
"ev_scenarios": [
```json
{
```json
"rank": 1,
```json
"title": "Le moins cher",
```json
"operators": ["Ionity"],
```json
"plans": ["Passport Power"],
```json
"total_cost_eur": 139.99,
```json
"charging_cost_eur": 128,
```json
"subscription_cost_eur": 11.99,
```json
"total_time_minutes": 980,
```json
"charging_time_minutes": 95,
```json
"number_of_stops": 4
```json
}
],
```json
"no_subscription_scenario": {
```json
"title": "Sans abonnement",
```json
"total_cost_eur": 161,
```json
"subscription_cost_eur": 0,
```json
"total_time_minutes": 1005,
```json
"number_of_stops": 5
```json
},
```json
"thermal_reference": {
```json
"fuel_cost_eur": 188,
```json
"driving_time_minutes": 885,
```json
"consumption_l_100": 6.5,
```json
"fuel_price_eur_l": 1.85
```json
}
```json
}

## 13.2 GET /api/vehicles
Retourne la liste des véhicules disponibles.

## 13.3 GET /api/vehicles/{id}
Retourne le détail d’un véhicule, incluant sa courbe de charge.

## 13.4 GET /api/operators
Retourne les opérateurs intégrés au MVP.

## 13.5 GET /api/operators/{id}/plans
Retourne les offres tarifaires d’un opérateur.

## 13.6 GET /api/stations/near-route
Retourne les bornes candidates le long d’un itinéraire.
Paramètres :
route geometry ;
min_power_kw ;
max_detour_minutes ;
connector ;
operators.


14. Algorithme fonctionnel MVP
## 14.1 Étape 1 — Calcul de l’itinéraire
L’application calcule :
géométrie ;
distance avec détails distance ville/route/autoroute ;
temps de route ;
découpage aller / retour si nécessaire.

## 14.2 Étape 2 — Filtrage des bornes
L’application conserve uniquement les bornes :
DC
puissance >= 100 kW
connecteur compatible
ouvertes au public
détour <= 5 minutes

## 14.3 Étape 3 — Génération des scénarios
L’application génère :
scénarios avec un opérateur ;
scénarios avec deux opérateurs ;
scénario sans abonnement.
Exemples :
Ionity seul
Tesla seul
Fastned seul
Electra seul
Ionity + Tesla
Ionity + Fastned
Tesla + Electra
Sans abonnement

## 14.4 Étape 4 — Simulation de chaque scénario
Pour chaque scénario :
initialiser le SOC au départ ;
calculer la distance atteignable ;
si destination atteignable, terminer ;
sinon chercher les bornes atteignables ;
choisir une borne pertinente ;
calculer SOC arrivée ;
calculer SOC cible ;
calculer énergie ajoutée ;
calculer temps de recharge ;
calculer coût ;
continuer jusqu’à destination.

## 14.5 Étape 5 — Classement
Les scénarios faisables sont classés par :
coût total croissant ;
temps total croissant ;
nombre d’arrêts croissant ;
détour total croissant.
L’application retourne :
les deux meilleurs scénarios recommandés ;
le meilleur scénario sans abonnement.


15. Backlog MVP
Epic 1 — Données véhicules
User story 1.1
En tant qu’utilisateur, je veux choisir mon modèle de voiture afin que le calcul utilise la bonne batterie, consommation et courbe de charge.
Critères d’acceptation
Une liste de véhicules est affichée.
Chaque véhicule dispose d’une capacité utile.
Chaque véhicule dispose d’une consommation ville/route/autoroute.
Chaque véhicule dispose d’une courbe de charge.
Le calcul utilise les données du véhicule sélectionné.

Epic 2 — Données opérateurs
User story 2.1
En tant qu’utilisateur, je veux que l’application compare les tarifs des opérateurs afin d’identifier le trajet le moins cher.
Critères d’acceptation
Les offres sans abonnement sont disponibles.
Les offres avec abonnement sont disponibles.
Le coût de l’abonnement est intégré au trajet.
Le coût total distingue recharge et abonnement.

Epic 3 — Recherche trajet
User story 3.1
En tant qu’utilisateur, je veux saisir un départ et une destination afin de calculer un trajet.
Critères d’acceptation
Les champs départ et destination sont disponibles.
Le temps de route hors recharge est calculé.
La distance totale est calculée.
L’aller-retour double ou complète correctement le trajet selon la logique retenue.

Epic 4 — Simulation recharge
User story 4.1
En tant qu’utilisateur, je veux que l’application simule mes arrêts recharge afin de connaître le coût et le temps total.
Critères d’acceptation
Le SOC est simulé tout au long du trajet.
Les bornes retenues sont DC ≥ 100 kW.
Les détours sont ≤ 5 minutes.
Le temps de recharge dépend de la courbe du véhicule.
Le coût dépend du tarif opérateur.

Epic 5 — Comparaison des scénarios
User story 5.1
En tant qu’utilisateur, je veux voir les deux meilleurs scénarios avec opérateurs recommandés et un scénario sans abonnement.
Critères d’acceptation
Deux scénarios recommandés sont affichés si disponibles.
Un scénario sans abonnement est affiché.
Les coûts sont comparables.
Les temps sont comparables.
Les abonnements sont explicitement affichés.

Epic 6 — Comparaison thermique
User story 6.1
En tant qu’utilisateur, je veux comparer mon trajet VE avec une voiture thermique afin de comprendre l’écart de coût et de temps.
Critères d’acceptation
Le coût carburant est calculé.
Le temps thermique est affiché.
Les hypothèses sont visibles.
L’écart avec le meilleur scénario VE est affiché.

16. Liste MVP recommandée
## 16.1 Véhicules à intégrer en premier
Renault Megane E-Tech 60 kWh ;
Renault Scenic E-Tech 87 kWh .

## 16.2 Opérateurs à intégrer en premier
Ionity ;
Fastned ;
Electra ;
Atlante ;
TotalEnergies ;
Allego ;
Engie Vianeo ;
Powerdot ;
IECharge ;
Lidl ;
McDonald.


17. Contraintes et risques
## 17.1 Qualité des données des bornes de charge
Risques :
doublons ;
opérateurs mal normalisés ;
puissance manquante ;
connecteurs mal renseignés ;
station fermée mais encore présente ;
données statiques non parfaitement à jour.

Mesure recommandée :
créer un processus de nettoyage ;
normaliser les noms opérateurs ;
exclure les bornes sans puissance connue ;
afficher une mention de prudence sur la disponibilité.

## 17.2 Tarifs opérateurs
Risques :
tarifs changeants ;
abonnements modifiés fréquemment ;
prix différents selon badge ou application ;
conditions complexes.

Mesure recommandée :
versionner les fichiers tarifaires ;
afficher la date de mise à jour ;
prévoir un back-office simple à terme ;
distinguer les tarifs “estimés” des tarifs confirmés.

## 17.3 Simulation de recharge
Risques :
courbes de charge approximatives ;
température non prise en compte ;
consommation réelle variable ;
trafic non pris en compte ;
puissance réelle borne différente de la puissance théorique.

Mesure recommandée :
afficher une estimation ;
intégrer une marge de sécurité ;
éviter les SOC trop bas ;
prévoir des coefficients conditions en v2.


18. Indicateurs de succès MVP
## 18.1 Indicateurs produit
nombre de trajets calculés ;
taux de calculs réussis ;
nombre moyen de scénarios faisables ;
taux de consultation du détail scénario ;
taux d’utilisation aller-retour ;
opérateurs les plus souvent recommandés.

## 18.2 Indicateurs techniques
temps moyen de calcul ;
taux d’erreur API itinéraire ;
taux d’erreur import des données de l’API de OpenData Réseaux-Energies (ODRE)  ;
nombre de bornes exploitables après filtrage ;
temps de réponse moyen.


19. Roadmap de réalisation
Sprint 1 — Cadrage données
Objectifs :
figer les fichiers véhicules ;
figer les fichiers opérateurs ;
intégrer quelques véhicules ;
intégrer quelques tarifs ;
valider les formules de calcul.

Livrables :
fichiers JSON véhicules ;
fichiers JSON opérateurs ;
calculateur coût simple.

Sprint 2 — Prototype sans carte
Objectifs :
permettre une saisie trajet simplifiée ;
calculer énergie et coût ;
comparer plusieurs opérateurs ;
afficher les trois scénarios.

Livrables :
formulaire ;
moteur de comparaison tarifaire ;
page résultats simplifiée.

Sprint 3 — Itinéraire et bornes de charge
Objectifs :
intégrer le calcul d’itinéraire ;
importer les bornes proches de l’itinéraire via l’API de OpenData Réseaux-Energies (ODRE)  ;
filtrer les bornes DC ≥ 100 kW ;
rattacher les bornes aux opérateurs.

Livrables :
base bornes ;
API stations proches du trajet ;
première carte.

Sprint 4 — Simulation SOC et recharge
Objectifs :
simuler batterie ;
choisir les arrêts ;
calculer temps de recharge ;
exploiter la courbe de charge.

Livrables :
moteur de planification ;
détail par arrêt ;
coût et temps par arrêt.

Sprint 5 — Finalisation MVP
Objectifs :
améliorer l’interface ;
afficher comparaison thermique ;
gérer aller-retour ;
stabiliser les résultats ;
préparer bêta test.

Livrables :
MVP web app ;
jeu de test trajets ;
documentation fonctionnelle ;
documentation hypothèses de calcul.


20. Critères d’acceptation globaux du MVP
Le MVP sera considéré comme fonctionnel si :
un utilisateur peut saisir un trajet France → France ;
un utilisateur peut choisir un véhicule ;
l’application calcule un aller simple ou un aller-retour ;
les bornes retenues sont uniquement DC ≥ 100 kW ;
les bornes retenues respectent un détour maximal de 5 minutes ;
l’application affiche deux scénarios recommandés si disponibles ;
l’application affiche un scénario sans abonnement ;
le coût des abonnements est intégré au coût total ;
le temps de recharge est estimé avec la courbe de charge véhicule ;
le coût thermique est affiché ;
les hypothèses de calcul sont visibles ;
un scénario infaisable est clairement signalé.


21. Recommandation finale
Le MVP doit rester concentré sur une promesse simple :
“Avant mon grand trajet, je sais quels opérateurs ou abonnements choisir pour payer mes recharges le moins cher possible.”

Pour maximiser les chances de réussite, je recommande de ne pas chercher tout de suite la perfection sur :
le temps réel ;
les tarifs exhaustifs ;
les conditions météo ;
le trafic ;
les petits réseaux locaux.

La priorité doit être :
un calcul économique lisible ;
une comparaison fiable entre opérateurs ;
une expérience utilisateur simple ;
une simulation suffisamment réaliste pour les grands trajets.

La prochaine étape logique serait de transformer cette spécification en backlog technique détaillé, avec les tâches frontend, backend, base de données, utilisation de l’API de ODRE, moteur de calcul et tests à réaliser.