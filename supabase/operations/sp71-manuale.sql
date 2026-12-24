-- V7.1 aggiornamento manuale server-side (solo dopo approvazione e con sp69.control.enabled = true e sp71.controllo.manuale = true).
-- Massimo un ciclo per slot di 15 minuti; generazione atomica o nessuna pubblicazione. Eseguito dal titolare, mai dal client.
begin isolation level repeatable read;
grant sp71_operatore to current_user with set true;
set local role sp71_operatore;
select sp71.aggiorna();
reset role;
revoke sp71_operatore from current_user;
commit;
