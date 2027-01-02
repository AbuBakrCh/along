-- On their own, as a new kind can't be used until the migration that adds it has finished.
alter type rules.notification_kind add value 'Ask starting';
alter type rules.notification_kind add value 'Ask expiring';
