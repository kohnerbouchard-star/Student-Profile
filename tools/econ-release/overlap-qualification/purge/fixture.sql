create schema private;
create table private.game_data_purge_control(singleton boolean primary key,environment_name text,r2_bucket_name text,arm_id uuid,armed_until timestamptz);
create table private.game_data_purge_requests(id uuid primary key,status text,game_session_id uuid,confirmed_arm_id uuid,last_error text,updated_at timestamptz,
 db_delete_token_hash text,db_delete_target_schema text,db_delete_target_table text,db_delete_target_position integer,
 r2_prefix text,r2_deleted_objects bigint default 0,r2_deleted_bytes bigint default 0,r2_deleted_at timestamptz);
insert into private.game_data_purge_control values(true,'synthetic','synthetic',null,null);
insert into private.game_data_purge_requests(id,status,game_session_id,confirmed_arm_id) values
 ('10000000-0000-4000-8000-000000000000','r2_deleting','20000000-0000-4000-8000-000000000000','30000000-0000-4000-8000-000000000000'),
 ('10000000-0000-4000-8000-000000000001','db_deleting','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000000');
