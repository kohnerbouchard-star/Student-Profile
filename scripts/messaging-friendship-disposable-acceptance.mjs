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
const projection = await readFile(new URL("../backend/supabase/migrations/20261210015230_project_direct_message_reply_authority_v1.sql", import.meta.url),"utf8");
const readAuthority = await readFile(new URL("../backend/supabase/migrations/20260721153000_compat_messaging_player_status_v1.sql", import.meta.url),"utf8");
const wrappers = readAuthority.slice(
  readAuthority.indexOf("create or replace function public.read_player_messages_v2("),
  readAuthority.indexOf("revoke all on function public.private_player_message_thread_payload_v1("),
);
assert.match(wrappers, /create or replace function public\.read_player_message_thread_v1\(/u);
try {
  // Small stand-in for the pre-existing tables; the candidate migration is exact.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE game_sessions(id uuid PRIMARY KEY,status text);
    CREATE TABLE players(id uuid PRIMARY KEY,game_session_id uuid REFERENCES game_sessions ON DELETE CASCADE,
      status text,player_identifier text,display_name text,UNIQUE(game_session_id,id),UNIQUE(game_session_id,player_identifier));
    CREATE TABLE message_game_policies(game_session_id uuid PRIMARY KEY,player_threads_enabled boolean);
    CREATE TABLE message_threads(id uuid PRIMARY KEY,game_session_id uuid,thread_type text,
      public_thread_id text,title text,contract_key text,story_character_key text,story_character_name text,
      status text default 'active',allow_player_replies boolean default true,updated_at timestamptz default now(),
      retention_until timestamptz default now()+interval '1 day');
    CREATE TABLE message_thread_participants(thread_id uuid,game_session_id uuid,player_id uuid,
      joined_at timestamptz default now(),last_read_at timestamptz);
    CREATE TABLE staff_users(id uuid PRIMARY KEY,display_name text);
    CREATE TABLE messages(thread_id uuid,game_session_id uuid,sender_type text,sender_player_id uuid,body text,
      sender_staff_user_id uuid,hidden_at timestamptz,created_at timestamptz default now(),
      public_message_id text default 'msg_' || replace(gen_random_uuid()::text,'-',''));
    INSERT INTO game_sessions VALUES ('${g}','active'),('${h}','active');
    INSERT INTO players VALUES ('${a}','${g}','active','A-01','Avery'),
      ('${b}','${g}','active','B-01','Lee'),('${c}','${g}','inactive','C-01','Lee inactive'),
      ('${d}','${h}','active','D-01','Lee outside');
    INSERT INTO message_threads (id,game_session_id,thread_type,public_thread_id,title) VALUES
      ('${t}','${g}','player','thr_' || repeat('a',32),'Direct'),
      ('${u}','${g}','contract','thr_' || repeat('b',32),'Contract');
    INSERT INTO message_thread_participants (thread_id,game_session_id,player_id) VALUES ('${t}','${g}','${a}'),('${t}','${g}','${b}'),
      ('${u}','${g}','${a}');
  `);
  await db.exec(migration);
  await db.exec(projection);
  await db.exec(wrappers);
  const change = (actor, peer, action, revision) => db.query("select change_player_message_friend_v1($1,$2,$3,$4,$5)",[g,actor,peer,action,revision]);
  const send = (actor,thread=t) => db.query("insert into messages (thread_id,game_session_id,sender_type,sender_player_id,body) values($1,$2,'player',$3,'fixture')",[thread,g,actor]);
  const read = async (actor,prefix=null) => (await db.query("select read_player_message_friends_v1($1,$2,$3) as result",[g,actor,prefix])).rows[0].result;
  const directId = "thr_"+"a".repeat(32);
  const contractId = "thr_"+"b".repeat(32);
  const thread = async (actor,id=directId) => (await db.query("select read_player_message_thread_v1($1,$2,$3,50) as result",[g,actor,id])).rows[0].result;
  const inbox = async (actor) => (await db.query("select read_player_messages_v2($1,$2) as result",[g,actor])).rows[0].result.threads;
  const denies = (p,error) => assert.rejects(p,{message:error});
  assert.deepEqual(await read(a,"Lee"),{canRequest:true,people:[{playerId:"B-01",name:"Lee",relationship:"none",revision:0}]});
  assert.deepEqual((await read(a,"%%")).people,[]);
  await denies(change(a,"D-01","request",0),"PLAYER_MESSAGE_RECIPIENT_NOT_FOUND");
  await denies(send(a),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  assert.equal((await thread(a)).allowPlayerReplies,false);
  await change(a,"B-01","request",0);
  assert.equal((await read(b)).people[0].relationship,"incoming");
  assert.equal((await read(a)).people[0].relationship,"outgoing");
  await denies(change(a,"B-01","accept",1),"PLAYER_MESSAGE_FRIEND_STALE");
  await denies(change(b,"A-01","request",0),"PLAYER_MESSAGE_FRIEND_STALE");
  await denies(send(a),"PLAYER_MESSAGE_FRIENDSHIP_REQUIRED");
  await change(b,"A-01","accept",1);
  await send(a); await send(b);
  const firstHistory = (await thread(a)).messages;
  assert.equal(firstHistory.length,2);
  assert.equal((await thread(a)).allowPlayerReplies,true);
  assert.equal((await thread(b)).allowPlayerReplies,true);
  await change(a,"B-01","remove",2);
  assert.equal((await thread(a)).allowPlayerReplies,false);
  assert.equal((await thread(b)).allowPlayerReplies,false);
  assert.deepEqual((await thread(a)).messages,firstHistory);
  assert.deepEqual((await inbox(a)).find((item) => item.id === directId),await thread(a));
  await denies(db.query("select read_player_message_thread_v1($1,$2,$3,50)",[h,d,directId]),"PLAYER_MESSAGE_THREAD_NOT_FOUND");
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
  await db.query("insert into messages (thread_id,game_session_id,sender_type,sender_player_id,body) values($1,$2,'system',null,'fixture')",[t,g]);
  assert.equal((await db.query("select count(*) as n from messages")).rows[0].n,5);
  assert.equal((await thread(a,contractId)).allowPlayerReplies,true);
  await db.query("insert into message_game_policies values($1,false)",[g]);
  assert.deepEqual(await read(a,"Lee"),{canRequest:false,people:[]});
  await denies(change(a,"B-01","request",8),"PLAYER_MESSAGE_THREADS_DISABLED");
  assert.deepEqual((await db.query(`select has_function_privilege('anon','read_player_message_friends_v1(uuid,uuid,text)','execute') as anon,
      has_function_privilege('authenticated','change_player_message_friend_v1(uuid,uuid,text,text,bigint)','execute') as authenticated,
      has_function_privilege('service_role','change_player_message_friend_v1(uuid,uuid,text,text,bigint)','execute') as service`)).rows[0],
      {anon:false,authenticated:false,service:true});
  console.log("Messaging friendship SQL passed: scoped discovery, explicit acceptance, sender and recipient removal, old request rejection, retained history, non-direct exceptions, gated policy, and ACL.");
} finally { await db.close(); }
