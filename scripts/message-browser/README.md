# Message browser

A small read-only browser for `store/messages.db`, using Node's HTTP server and
NanoClaw's existing `better-sqlite3` dependency. No build step or extra runtime
packages. Runs separately from the assistant and never imports its database
initialization or migrations.

```sh
npm run browse:messages
```

Binds to the IPv4 address returned by `tailscale ip -4`, port 8787. Override with
`BROWSER_HOST` and `BROWSER_PORT`. Open the exact IP/port URL printed at startup;
the server checks Host and Origin. Access is controlled by your Tailscale network
policy; anyone permitted to reach this port can read the stored messages.

Search message text or sender names, filter by chat, bot/human, and inclusive UTC
dates, and browse 200 messages per page in either order. Filters are stored in the
URL for bookmarking. Display times use the browser's timezone. Refresh loads the
latest database contents. Message bodies are displayed as plain text.

The installed user service on this machine is `nanoclaw-message-browser`:

```sh
systemctl --user status nanoclaw-message-browser
systemctl --user restart nanoclaw-message-browser
systemctl --user stop nanoclaw-message-browser
journalctl --user -u nanoclaw-message-browser
```

Its unit is at `~/.config/systemd/user/nanoclaw-message-browser.service` and pins
this machine's Tailscale address and Node executable. Update those paths if Node
or the machine address changes. The service is enabled at boot (user lingering
is enabled), automatically restarts on failure, and has a read-only filesystem.
