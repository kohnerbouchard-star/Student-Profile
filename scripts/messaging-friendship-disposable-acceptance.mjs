import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
// Explicit tool path keeps PGlite out of the application's dependencies.
const modulePath = process.env.ECONOVARIA_PGLITE_MODULE;
if (!modulePath?.startsWith("/")) throw new Error("Set ECONOVARIA_PGLITE_MODULE to the isolated PGlite module.");
const { PGlite } = await import(pathToFileURL(modulePath));
const db = new PGlite();
const g = "00000000-0000-4000-8000-000000000001";
const h = "00000000-0000-4000-8000-000000000002";
const [a,b,c,d] = [11,12,13,14].map(n => "00000000-0000-4000-8000-0000000000"+n);
const [t,u] = [21,22].map(n => "00000000-0000-4000-8000-0000000000"+n);
const migration = await readFile(new URL("../backend/supabase/migrations/20261208220400_gate_direct_messaging_on_player_friendship.sql", import.meta.url),"utf8");
try {
  // Small stand-in for the pre-existing tables; the candidate migration is exact.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE game_sessions(id uuid PRIMARY KEY,status text);
    CREATE TABLE players(id uuid PRIMARY KEY,game_session_id uuid REFERENCES game_sessions ON DELETE CASCADE,
      status text,player_identifier text,display_name text,UNIQUE(game_session_id,id),UNIQUE(game_session_id,player_identifier));
    CREATE TABLE message_game_policies(game_session_id uuid PRIMARY KEY,player_threads_enabled boolean);
    CREATE TABLE message_threads(id uuid PRIMARY KEY,game_session_id uuid,thread_type text);
    CREATE TABLE message_thread_participants(thread_id uuid,game_session_id uuid,player_id uuid);
    CREATE TABLE messages(thread_id uuid,game_session_id uuid,sender_type text,sender_player_id uuid,body text);
    INSERT INTO game_sessions VALUES ('${g}','active'),('${h}','active');
    INSERT INTO players VALUES ('${a}','${g}','active','A-01','Avery'),
      ('${b}','${g}','active','B-01','Lee'),('${c}','${g}','inactive','C-01','Lee inactive'),
      ('${d}','${h}','active','D-01','Lee outside');
    INSERT INTO message_threads VALUES ('${t}','${g}','player'),('${u}','${g}','contract');
    INSERT INTO message_thread_participants VALUES ('${t}','${g}','${a}'),('${t}','${g}','${b}');
  `);
  await db.exec(migration);
  const change = (actor, peer, action, revision) => db.query("select change_player_message_friend_v1($1,$2,$3,$4,$5)",[g,actor,peer,action,revision]);
  const send = (actor,thread=t) => db.query("insert into messages values($1,$2,'player',$3,'fixture')",[thread,g,actor]);
  const read = async (actor,prefix=null) => (await db.query("select read_player_message_friends_v1($1,$2,$3) as result",[g,actor,prefix])).rows[0].result;
  const denies = (p,error) => assert.rejects(p,{message:error});
  assert.deepEqual(await read(a,"Lee"),{canRequest:true,people:[{playerId:"B-01",name:"Lee",relationship:"none",revision:0}]});
  assert.deepEqual((await read(a,"%%")).people,[]);
  await denies(change(a,"D-01","request",0),"PLAYER_MESSAGE_RECIPIENT_NOT_FOUND");
  await denies(send(a),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await change(a,"B-01","request",0);
  assert.equal((await read(b)).people[0].relationship,"incoming");
  assert.equal((await read(a)).people[0].relationship,"outgoing");
  await denies(change(a,"B-01","accept",1),"PLAYER_MESSAGE_FRIEND_STALE");
  await denies(change(b,"A-01","request",0),"PLAYER_MESSAGE_FRIEND_STALE");
  await denies(send(a),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await change(b,"A-01","accept",1);
  await send(a); await send(b);
  await change(a,"B-01","remove",2);
  await denies(send(a),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await denies(send(b),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await denies(change(a,"B-01","request",0),"PLAYER_MESSAGE_FRIEND_STALE");
  await change(b,"A-01","request",3);
  await change(a,"B-01","remove",4);
  await denies(change(a,"B-01","accept",4),"PLAYER_MESSAGE_FRIEND_STALE");
  await change(a,"B-01","request",5);
  await change(b,"A-01","accept",6);
  await send(a);
  await change(b,"A-01","remove",7);
  await denies(send(a),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await denies(send(b),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await send(a,u);
  await db.query("insert into messages values($1,$2,'system',null,'fixture')",[t,g]);
  assert.equal((await db.query("select count(*) as n from messages")).rows[0].n,5);
  await db.query("insert into message_game_policies values($1,false)",[g]);
  assert.deepEqual(await read(a,"Lee"),{canRequest:false,people:[]});
  await denies(change(a,"B-01","request",8),"PLAYER_MESSAGE_THREADS_DISABLED");
  assert.deepEqual((await db.query(`select has_function_privilege('anon','read_player_message_friends_v1(uuid,uuid,text)','execute') as anon,
      has_function_privilege('authenticated','change_player_message_friend_v1(uuid,uuid,text,text,bigint)','execute') as authenticated,
      has_function_privilege('service_role','change_player_message_friend_v1(uuid,uuid,text,text,bigint)','execute') as service`)).rows[0],
      {anon:false,authenticated:false,service:true});
  console.log("Messaging friendship SQL passed: scoped discovery, explicit acceptance, sender and recipient removal, old request rejection, retained history, non-direct exceptions, gated policy, and ACL.");
} finally { await db.close(); }
