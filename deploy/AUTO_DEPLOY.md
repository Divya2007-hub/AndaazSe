# Production updates

Push or merge reviewed application changes into **main**. The existing EC2 host checks the public GitHub repository about three minutes after each check finishes. It builds the newest commit on ARM64, runs the frontend and backend tests in containers without network or production storage, and checks main again before switching. A newer push supersedes an older pending build.

The old app serves during the build. A recent active or paused recording delays the switch for up to 30 minutes from its latest status update. The single API container restarts briefly during rollout. Caddy stays up. The updater verifies SQLite backups, keeps the last five automatic backups on the same disk, and restores the previous image if the new API fails local HTTPS checks. Rollback does not undo database changes. Plan any incompatible migration separately.

Only trusted maintainers should have write access to main. Code on this branch runs with the application's production permissions. Protect the branch with reviews and secure maintainer accounts. This setup requires a public repository, EC2 outbound HTTPS, Docker 25 with the classic builder, the existing Compose configuration and its persistent volume. No GitHub token, inbound webhook, laptop or extra AWS service is required. Builds consume host CPU, disk and network. No automatic changes are made to host configuration, secrets, Compose or the updater itself.

## Check the server

```sh
sudo systemctl list-timers andaazse-update.timer
sudo journalctl -u andaazse-update.service -n 50 --no-pager
sudo cat /var/lib/andaazse-release/deployed
sudo docker inspect -f '{{.State.Health.Status}}' andaazse-api-1
```

A failed build leaves production running. A new push can be picked up on the next check. The same failed revision waits an hour before retrying. To pause future checks, run `sudo systemctl disable --now andaazse-update.timer` and let any running service finish. To revert a bad application change, revert the commit on main.

## Install or refresh the host updater

After reviewing the files, run these commands on the existing host from the directory containing the three updater files. The service expects the existing Compose file at `/home/ec2-user/deploy/compose.yaml`. Use LF line endings.

```sh
sudo install -d -m 755 /usr/local/lib/andaazse
sudo install -m 644 auto_update.py /usr/local/lib/andaazse/
sudo install -m 644 andaazse-update.service andaazse-update.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now andaazse-update.timer
sudo systemctl start --no-block andaazse-update.service
```
