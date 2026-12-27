# Environment backup

These two age files share a passphrase stored separately by the project owner. A clone alone cannot unlock them.

To restore, install the age CLI, use a fresh checkout without existing environment files, and run these commands from the repository root. Enter the passphrase at each prompt.

```sh
age --decrypt -o .env.local backups/environment/frontend.env.age
age --decrypt -o server/.env backups/environment/server.env.age
```

Keep the passphrase and decrypted files outside version control. Never copy server credentials into the frontend.
