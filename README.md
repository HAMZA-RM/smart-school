# Smart School

Plateforme de gestion scolaire légère inspirée de Classroom : les enseignants créent des classes et les étudiants les rejoignent avec un code. Les cours, devoirs, notes, présences et visioconférences sont associés à une classe.

## Technologies

- Frontend : HTML, CSS et JavaScript vanilla (`fetch`)
- API : Python et Flask
- Base : SQLite et SQLAlchemy
- Authentification : sessions Flask et mots de passe Werkzeug hashés
- Récupération de mot de passe : demande dans l’application, vérification par un enseignant, mot de passe temporaire
- Visioconférence : Jitsi Meet intégré dans un iframe

## Installation

Utilise Python 3.10 ou plus récent. Depuis la racine du projet :

```powershell
cd backend
python -m venv .venv
\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Sous macOS/Linux, active l’environnement avec `source .venv/bin/activate`.

## Lancement

Depuis `backend/`, lance Flask :

```powershell
flask --app app run --debug
```

Ouvre <http://127.0.0.1:5000>. En local, une clé secrète aléatoire et stable est créée dans `backend/.secret_key` (ignorée par Git). La base `backend/school.db` et les dossiers de dépôt sous `uploads/` sont créés automatiquement. `--debug` est réservé au développement local.

### Sécurité pour une mise en ligne

- Définis `APP_ENV=production` et une longue clé aléatoire dans `SECRET_KEY` (génération possible avec `python -c "import secrets; print(secrets.token_hex(32))"`). Sans clé explicite, Flask refusera de démarrer.
- Utilise HTTPS et garde `SESSION_COOKIE_SECURE=true` en production. Cette option reste désactivée en HTTP local pour préserver le fonctionnement de la connexion.
- Définis `TEACHER_SIGNUP_CODE` pour autoriser les inscriptions d’enseignants en production; les inscriptions étudiantes restent ouvertes.
- CORS est fermé par défaut. Si l’interface est hébergée séparément, configure uniquement les origines complètes et fiables dans `CORS_ORIGINS`, séparées par des virgules.
- Les changements de données exigent l’en-tête CSRF ajouté par le frontend. Conserve `smartSchoolApiFetch` pour tout nouvel appel API qui modifie des données.
- Connexion, inscription et demandes de réinitialisation sont limitées à 10 tentatives par minute et par adresse IP dans le serveur local. Pour un déploiement à plusieurs processus, remplace cette limite mémoire par une limite partagée (Redis ou proxy).
- Les fichiers envoyés ont une taille maximale de 32 Mo, des extensions autorisées et des noms de stockage aléatoires. Sauvegarde régulièrement `backend/school.db` et `uploads/`.
- Ne publie pas le serveur Flask de développement sur Internet. Utilise un serveur WSGI derrière HTTPS.

### Lancer uniquement depuis VS Code (Windows)

1. Dans VS Code, choisis **File > Open Folder...** et ouvre le dossier `entrepreneurial proj` (celui qui contient `.vscode`, `backend` et `frontend`).
2. Lance **Terminal > Run Build Task...** puis choisis **Démarrer Smart School**. Tu peux aussi utiliser `Ctrl+Shift+B`.
3. Quand le terminal affiche `http://127.0.0.1:5000`, fais `Ctrl+clic` sur le lien pour ouvrir le site.

Pour arrêter le serveur, sélectionne le terminal Smart School et fais `Ctrl+C`.

### Démarrage en un clic (Windows)

Double-clique sur `Démarrer Smart School.bat` à la racine du projet. Il démarre Flask et ouvre directement l’inscription dans le navigateur. Laisse la fenêtre du serveur ouverte pendant l’utilisation. Sur le même Wi-Fi, un autre appareil de confiance peut ouvrir `http://ADRESSE-IPv4-DE-CE-PC:5000` ; trouve l’adresse IPv4 dans **Paramètres Windows > Réseau et Internet > Wi-Fi > Propriétés**. Garde cet accès sur un réseau privé de confiance, sans redirection de port sur le routeur.

## Données de démonstration

Dans un second terminal, toujours depuis `backend/` :

```powershell
python seed_demo.py
```

Comptes enseignants : `nadia.teacher@demo.school`, `youssef.teacher@demo.school`. Comptes étudiants : `student1@demo.school` à `student5@demo.school`. Mot de passe commun : `DemoPass123!`.

Le script peut être relancé : il ajoute les éléments manquants et conserve les comptes existants.

## Modules disponibles

- Inscription/connexion et rôles enseignant/étudiant
- Classes avec filières GRS/GE, modules, codes d’invitation et contrôle d’accès
- Modification et suppression des classes par leur enseignant propriétaire
- QR d’invitation renouvelé toutes les 30 secondes (chaque lien reste valide 90 secondes)
- Flux d’annonces et commentaires
- Supports de cours, TD et TP (fichier ou lien; titre créé automatiquement pour les cours)
- Devoirs/examens, dépôts, correction et notes privées par étudiant
- Appel par séance et justificatifs d’absence
- Emploi du temps hebdomadaire
- Salle Jitsi unique par classe
- Demandes à l’administration : réservation de salle/terrain, assurance avec instructions de paiement hors ligne, documents
- Assistant Smart School en français, anglais, arabe et darija
- Offre annuelle Smart Class Pro affichée à 20 $; l’offre et le paiement en ligne restent à configurer

## Dossiers

```text
backend/      Application Flask, modèles, routes, dépendances et données de démo
frontend/     Pages HTML, CSS et JavaScript vanilla
uploads/      Supports, dépôts étudiants et justificatifs
```
