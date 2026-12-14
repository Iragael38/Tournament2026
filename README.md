<img src="logo.svg" alt="Logo Badadonf" width="120">

# BADADONF - Saint Marcellin — tournoi de badminton à la mêlée

Une petite appli web de l'association **Badadonf** pour gérer un tournoi de badminton **en double, sans équipes fixes** : à chaque match, les paires sont tirées au sort parmi les joueurs présents, et chacun accumule ses propres résultats.

Pensée pour une table de marque en bord de terrain : un téléphone ou un ordinateur, pas de compte, pas d'Internet nécessaire.

## Ce que fait l'appli

- **Terrains, en trois étapes** :
  1. *Remplir* : l'appli propose les équipes sur les terrains libres (un terrain ou les 6 d'un coup). Tant que les équipes ne sont pas validées, le même bouton devient *Nouveau tirage* : il refait les équipes proposées avec des paires différentes (les matchs déjà lancés ne bougent pas ; confirmation si vous avez fait des remplacements à la main).
  2. *Valider les équipes* : on ajuste si besoin, puis on valide terrain par terrain ou tous d'un coup. Le chrono démarre.
  3. *Valider les scores* : on saisit les scores au fil des fins de match, puis un seul bouton valide tous les scores saisis. Les terrains sans score sont laissés en cours.
- **Type de match** : *mélange libre* (sans critère) ou *mixte* (chaque équipe = une femme et un homme). Un bouton l'applique à tous les terrains, et un bouton en haut de chaque terrain le change pour ce terrain seulement. Le mixte utilise le genre renseigné dans l'onglet Joueurs.
- **Ajuster une proposition** : chaque joueur d'un terrain proposé se remplace par un joueur existant (en attente, du même terrain ou d'un autre terrain à valider) ; les deux joueurs échangent leur place.
- **Tirage équitable** : passent d'abord ceux qui ont le moins joué (un retardataire entre dans la file au niveau de ceux qui ont le moins joué, sans enchaîner tous les matchs manqués), puis ceux qui attendent depuis le plus longtemps. Quand plusieurs terrains sont à remplir, ils sont tirés ensemble : l'appli répartit les joueurs entre les terrains pour éviter de rejouer avec ou contre les mêmes personnes (partenaires, adversaires, et toute rencontre déjà faite), et, si les niveaux sont renseignés, équilibre les équipes. Les joueurs à égalité (même nombre de matchs) sont interchangeables, ce qui évite que les 4 joueurs d'un même match se retrouvent ensemble au tour suivant. Dans les menus de remplacement, chaque nom indique « déjà partenaires N× » et le nombre de rencontres avec les autres joueurs du terrain.
  Conseil : pour le meilleur brassage, remplissez plusieurs terrains à la fois (bouton *Remplir*) plutôt qu'un par un.
- **Joueurs** : bouton « + Joueur » sur la page Terrains pour ajouter un retardataire en quelques secondes ; inscription d'une liste entière ; correction d'un nom, genre (pour les podiums et le mixte), joueur « absent » (blessure, départ) sans perdre ses résultats, niveau facultatif.
- **Classement individuel** : pourcentage de victoires, puis écart de points moyen par match. Il reste juste même si tout le monde n'a pas joué le même nombre de matchs.
  Le tableau indique aussi le temps de jeu total et la durée moyenne des matchs de chaque joueur (de la validation des équipes à celle du score). Un appui sur un intitulé de colonne trie le tableau selon cette colonne (un 2e appui inverse) ; la colonne # garde le rang officiel.
- **Statistiques** (onglet du même nom) :
  - le tournoi en chiffres : matchs joués, durée moyenne, temps de jeu cumulé, match le plus long, le plus court, plus gros écart, matchs serrés. Chaque case liée à un match indique son numéro, son terrain, les joueurs et le score ; un appui ouvre ce match dans l'onglet Matchs (ou la liste des matchs serrés) ;
  - podiums général, femmes et hommes au choix : % de victoires, écart de points cumulé, plus longue série de victoires, points par match, temps de jeu. Pour les moyennes, seuls les joueurs ayant joué au moins le nombre médian de matchs sont classés ;
  - graphique en barres de tous les joueurs, du plus petit au plus grand (ou l'inverse), filtrable par genre : % de victoires, écart cumulé, points marqués, points par match, matchs joués, temps de jeu, durée moyenne.
- **Contrôle des scores** (Réglages) : *règles du badminton* par défaut (le vainqueur atteint 21 avec 2 points d'écart, au-delà le match s'arrête dès 2 points d'avance, au plus tard à 30 ; plafond 21 pour un match en 15, 15 pour un match en 11), ou *score libre* pour des matchs au temps (égalités acceptées). Un score hors règles peut être gardé en le validant deux fois (abandon, blessure).
- **Corriger un score** : bouton « Annuler » juste après une validation (tant que le match suivant du terrain n'est pas lancé), lien « corriger » sous chaque terrain pour le match précédent, ou onglet Matchs › Modifier, avec un bouton « ⇄ Inverser » si les scores ont été attribués à la mauvaise équipe.
- **Aide** : encadré « Comment ça marche » sur la page Terrains (bouton « ? » pour le rouvrir).
- **Mode écran** : terrains et classement en grand, pour une télé ou un vidéoprojecteur.
- **Hors ligne** : une fois ouverte, l'appli fonctionne sans réseau et peut s'installer sur l'écran d'accueil.
- **Test** : 36 joueurs fictifs, et un bouton « Scores aléatoires (test) » sur la page Terrains qui remplit les scores vides des matchs en cours ; on les valide ensuite avec le bouton 3, comme en vrai.

## Utilisation

1. Ouvrir l'appli dans Chrome (Android) ou n'importe quel navigateur récent.
2. Onglet **Joueurs** › *Inscrire une liste* : coller la liste des inscrits, **un joueur par ligne**, avec si besoin le genre et le niveau :
   ```
   Camille, F
   Léo ; H ; 3
   Sarah (F)
   Hugo
   ```
   On peut aussi copier directement les colonnes d'un tableur (Nom, Genre, Niveau) ; une ligne d'en-tête est ignorée. Genre : F/H ou Femme/Homme ; niveau : 1, 2, 3 ou débutant/moyen/confirmé. Les noms déjà inscrits sont ignorés et un bilan s'affiche.
3. Onglet **Réglages** : vérifier le nombre de terrains (6 par défaut) et les points (21).
4. Onglet **Terrains** : utiliser les trois boutons en bas d'écran, dans l'ordre : **1 Remplir les terrains**, **2 Valider les équipes**, **3 Valider les scores saisis**.

**Installer sur Android** : dans Chrome, menu ⋮ puis « Ajouter à l'écran d'accueil ».

## Résultats en ligne (QR code spectateurs)

Un organisateur peut publier le tournoi : chacun scanne alors un QR code et suit en direct les terrains, la file d'attente, le classement et les statistiques, **en lecture seule**.

- **Publier** : onglet Réglages › Résultats en ligne › « Se connecter avec Google » puis « Publier ce tournoi en ligne ». Chaque validation (équipes, scores, joueurs) part ensuite automatiquement ; sans réseau, l'envoi se fait au retour de la connexion. Un point « ● en ligne » s'affiche dans l'en-tête.
- **Partager** : bouton « QR code spectateurs » (Réglages ou page Terrains). Le lien a la forme `…/?voir=<identifiant>`.
- **Changer d'appareil** : sur un autre téléphone, Réglages › Résultats en ligne › « Se connecter avec Google ». Si l'appareil est vide, le tournoi en ligne le plus récent est chargé automatiquement ; sinon, la carte « Tournois en ligne » liste les tournois avec un bouton « Charger sur cet appareil ». On peut aussi, depuis la page spectateur, utiliser le panneau « Organisateur ? Se connecter pour saisir les scores » en haut de la page.
- **Deux appareils en même temps** : chaque envoi porte un numéro de version. Si un autre appareil a modifié le tournoi entre-temps, l'envoi s'arrête (point rouge, encadré orange) et l'organisateur choisit : « Charger la version en ligne » ou « Envoyer ma version à la place ». Rien n'est écrasé sans ce choix. Un appareil n'envoie que s'il a réellement modifié le tournoi.
- **Après le tournoi** : un administrateur supprime la version en ligne (« Supprimer les résultats en ligne », ou « Supprimer » sur chaque ligne de la carte « Tournois en ligne »). Le tournoi enregistré sur les téléphones n'est pas touché.
- Sont publiés : prénoms, genres, matchs et scores. Les niveaux ne sont pas publiés.

### Configuration Firebase (une seule fois)

Projet Firebase `badadonf-tournoi`, base Firestore et connexion Google déjà créées. Il reste :

1. **Règles de sécurité** : Firestore › onglet *Règles* : remplacer le contenu par celui de [`firestore.rules`](firestore.rules), puis *Publier*. À refaire à chaque modification de ce fichier.
2. **Liste des organisateurs** : Firestore › onglet *Données* › collection `config`, document `organisateurs`, avec deux champs de type **array** (une valeur *string* par adresse, **en minuscules**) :
   - `admins` : administrateurs (saisie + gestion de la liste depuis l'appli) ;
   - `emails` : organisateurs (saisie des scores).

   Ensuite, un administrateur gère la liste depuis l'appli : Réglages › **Organisateurs** (ajouter, retirer, nommer ou retirer un administrateur). Il reste toujours au moins un administrateur, et personne ne peut se retirer soi-même.
3. **Domaine autorisé** : Authentication › Paramètres › Domaines autorisés : `iragael38.github.io`.

La configuration publique du projet est dans `cloud.js` (ces valeurs ne sont pas secrètes). Le SDK Firebase est embarqué dans `vendor/firebase.js` (voir `tools/README.md`) et n'est chargé que si l'on publie ou consulte un tournoi en ligne.

## Données et vie privée

- Par défaut, tout reste **dans le navigateur de l'appareil** (localStorage). Rien n'est envoyé sur Internet tant que l'organisateur ne publie pas le tournoi (voir ci-dessus). Il n'y a pas de statistiques de visite.
- Les données disparaissent si l'on vide les données du navigateur ou si l'on utilise la navigation privée. Pensez à **copier la sauvegarde** de temps en temps (onglet Réglages).
- Sans publication, chaque appareil a son propre tournoi : ouvrir l'appli sur un autre téléphone ne partage pas les scores.

## Mettre l'appli en ligne avec GitHub Pages

1. Dans le dépôt : **Settings › Pages**.
2. Source : « Deploy from a branch », branche `main`, dossier `/ (root)`, puis **Save**.
3. Après une minute, l'appli est en ligne à l'adresse `https://<votre-compte>.github.io/<nom-du-depot>/`.

Chaque modification envoyée sur `main` met l'appli à jour. Pensez à augmenter `VERSION` dans `sw.js` et le numéro `?v=` de `style.css` et `app.js` dans `index.html`, pour que les téléphones récupèrent la nouvelle version.

## Organisation du code

```
index.html            la page : structure et onglets
style.css             l'apparence
app.js                toute la logique (données, tirage, classement, affichage)
sw.js                 service worker : garde l'appli en mémoire pour le hors ligne
manifest.webmanifest  nom, icône et couleurs pour l'installation
logo.svg              logo de l'association
icons/                icônes de l'écran d'accueil (tirées du logo)
vendor/qrcode.js      génération du QR code (Kazuhiko Arase, licence MIT)
vendor/firebase.js    SDK Firebase 13.2.0 (Google, licence Apache-2.0), avis dans vendor/firebase.LICENSES.txt
cloud.js              résultats en ligne : connexion, publication, suivi en direct
firestore.rules       règles de sécurité de la base, à coller dans la console Firebase
tools/                comment reconstruire vendor/firebase.js
```

Le principe : un seul objet `S` contient les joueurs, les matchs et les réglages. Les statistiques, la file d'attente et le classement sont **recalculés** à partir des matchs à chaque affichage ; corriger un score met donc tout à jour automatiquement. Le détail est en tête de `app.js`.

Pour tester en local : ouvrir `index.html` dans un navigateur suffit (le mode hors ligne, lui, ne s'active qu'en https).

## À venir

- Variante **au temps** : tous les terrains lancés ensemble, compte à rebours commun.

## Licence

Le code est sous licence MIT : voir [LICENSE](LICENSE).

Le logo (`logo.svg` et les images du dossier `icons/`) appartient à l'association Badadonf. Il n'est pas couvert par la licence MIT et ne peut pas être réutilisé sans son accord.
