# 🦄 Haras des Songes — Écurie & Élevage Féerique

Jeu de gestion d'écurie et d'élevage dans le navigateur, avec simulation en temps réel / semi-active et esthétique pastel.

🌐 **Jouer en ligne** : https://rhiannon-game.web.app

---

## ✨ Fonctionnalités

- **Deux vues animées** :
  - **Vue du Pré & Troupeau** : prairie fleurie avec cycle jour/nuit, cerisiers en fleurs, papillons et chevaux qui se déplacent et broutent librement.
  - **Vue des Écuries** : boxes individuels avec plaques nominatives et état de propreté de la litière.
- **Élevage & Génétique** :
  - 9 robes réparties en 4 raretés (*Commun*, *Rare*, *Épique*, *Féerique*) et marques blanches.
  - Prédiction des robes avant la reproduction, suivi de gestation en temps réel et croissance des poulains.
- **Gestion & Progression** :
  - Jauges de faim, énergie, bonheur et propreté, avec sauvegarde automatique dans `localStorage`.
  - Concours pour gagner des Écus et des Rubans, marché aux chevaux et améliorations semi-actives (*Palefrenier Féerique*, *Fontaine aux Pétales*, agrandissement des boxes).
  - Contrôles de vitesse : Pause, `1×`, `2×`, `5×`.

---

## 🚀 Lancer en local

Le jeu utilise des modules ES natifs (`type="module"`), il doit donc être servi via un serveur HTTP local (et non ouvert directement en `file://`) :

```bash
python3 -m http.server 8765
```

Puis ouvrez **http://localhost:8765** dans votre navigateur.

---

## ☁️ Déployer sur Firebase Hosting

- **Projet Firebase** : `rhiannon-30ac3` (configuré dans `.firebaserc`)
- **Site Hosting** : `rhiannon-game` (`https://rhiannon-game.web.app`, configuré dans `firebase.json`)

Pour redéployer après une modification :

```bash
firebase deploy --only hosting --project rhiannon-30ac3
```

---

## 📁 Structure du projet

- `index.html` : Structure de l'interface (HUD, scène, inspecteur, onglets)
- `styles.css` : Thème pastel et mise en page
- `js/data.js` : Robes, mutations génétiques, noms, concours et améliorations
- `js/engine.js` : Moteur de simulation, élevage, économie et sauvegarde `localStorage`
- `js/renderer.js` : Rendu Canvas 2D du pré, des écuries et des chevaux animés
- `js/ui.js` : Gestion des interactions et des onglets
- `js/main.js` : Boucle principale et initialisation
- `firebase.json` / `.firebaserc` : Configuration Firebase Hosting
