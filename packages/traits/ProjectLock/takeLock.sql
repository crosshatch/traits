update locks set holder = :holder, pid = :pid where key = :key and holder = :held returning holder
