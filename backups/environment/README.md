# Environment backup

These three age files share a passphrase stored separately by the project owner. A clone alone cannot unlock them.

To restore, install the age CLI, use a fresh checkout without existing environment files, and run these commands from the repository root. Enter the passphrase at each prompt.

```sh
age --decrypt -o .env.development.local backups/environment/frontend.env.age
age --decrypt -o server/.env backups/environment/server.env.age
age --decrypt -o "server/MINOR PROJECT.txt" backups/environment/server-notes.txt.age
```

The public frontend settings already ship in the tracked .env.local file. Restore the frontend backup only if you need a local override. The server notes are optional and are not used at runtime. Keep the passphrase and decrypted files outside version control. Never copy server credentials into the frontend.
