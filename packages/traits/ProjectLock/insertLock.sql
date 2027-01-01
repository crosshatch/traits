insert into locks (key, holder, pid) values (:key::text, :holder, :pid) on conflict do nothing returning holder
