SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;
CREATE SCHEMA bym;
CREATE FUNCTION bym.casino_net_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          INSERT INTO bym.casino_net (user_id, net)
            SELECT user_id, sum(payout::bigint - stake::bigint) FROM casino_net_new WHERE status = 'settled' GROUP BY user_id
              HAVING sum(payout::bigint - stake::bigint) <> 0 ORDER BY user_id
            ON CONFLICT (user_id) DO UPDATE SET net = bym.casino_net.net + EXCLUDED.net;
        ELSIF TG_OP = 'UPDATE' THEN
          INSERT INTO bym.casino_net (user_id, net)
            SELECT user_id, sum(d) FROM (
                SELECT user_id, payout::bigint - stake::bigint AS d FROM casino_net_new WHERE status = 'settled'
                UNION ALL
                SELECT user_id, -(payout::bigint - stake::bigint) FROM casino_net_old WHERE status = 'settled'
              ) x GROUP BY user_id HAVING sum(d) <> 0 ORDER BY user_id
            ON CONFLICT (user_id) DO UPDATE SET net = bym.casino_net.net + EXCLUDED.net;
        ELSE
          -- (a player's row may be gone already: an account deleted takes its bets with it)
          UPDATE bym.casino_net c SET net = c.net - x.d
            FROM (SELECT user_id, sum(payout::bigint - stake::bigint) AS d FROM casino_net_old WHERE status = 'settled' GROUP BY user_id) x
           WHERE c.user_id = x.user_id AND x.d <> 0;
        END IF;
        RETURN NULL;
      END
      $$;
SET default_tablespace = '';
CREATE TABLE bym.admin_log (
    id integer NOT NULL,
    at timestamp with time zone NOT NULL,
    admin_id integer NOT NULL,
    admin_name character varying(64) NOT NULL,
    action character varying(64) NOT NULL,
    target_id integer,
    target_name character varying(64),
    details character varying(1000) DEFAULT ''::character varying NOT NULL
);
CREATE SEQUENCE bym.admin_log_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.admin_log_id_seq OWNED BY bym.admin_log.id;
CREATE TABLE bym.admin_test_snapshot (
    userid integer NOT NULL,
    taken_at timestamp with time zone DEFAULT now() NOT NULL,
    saves jsonb NOT NULL,
    cells jsonb NOT NULL
);
CREATE TABLE bym.alliance (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    image integer DEFAULT 1 NOT NULL,
    description character varying(255) DEFAULT ''::character varying NOT NULL,
    leader_userid integer NOT NULL,
    leader_name character varying(255) DEFAULT ''::character varying NOT NULL,
    world_id character varying(255) NOT NULL,
    map_version integer DEFAULT 2 NOT NULL,
    created_at timestamp with time zone NOT NULL,
    tag character varying(5),
    crest character varying(32),
    officer_perms jsonb DEFAULT '{}'::jsonb NOT NULL
);
CREATE SEQUENCE bym.alliance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_id_seq OWNED BY bym.alliance.id;
CREATE TABLE bym.alliance_invite (
    id integer NOT NULL,
    alliance_id integer NOT NULL,
    user_id integer NOT NULL,
    type character varying(255) NOT NULL,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    message character varying(200),
    invited_by integer,
    CONSTRAINT alliance_invite_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'accepted'::character varying, 'declined'::character varying])::text[]))),
    CONSTRAINT alliance_invite_type_check CHECK (((type)::text = ANY ((ARRAY['invite'::character varying, 'request'::character varying])::text[])))
);
CREATE SEQUENCE bym.alliance_invite_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_invite_id_seq OWNED BY bym.alliance_invite.id;
CREATE TABLE bym.alliance_message (
    id bigint NOT NULL,
    alliance_id integer NOT NULL,
    user_id integer NOT NULL,
    target_alliance_id integer,
    message_type character varying(255) DEFAULT 'message'::character varying NOT NULL,
    body character varying(255) DEFAULT ''::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT alliance_message_type_check CHECK (((message_type)::text = ANY ((ARRAY['message'::character varying, 'joined'::character varying, 'left'::character varying, 'kicked'::character varying, 'promoted'::character varying, 'created'::character varying, 'relationship'::character varying, 'powerup_activated'::character varying, 'powerup_purchase'::character varying, 'pinned'::character varying, 'officer'::character varying, 'renamed'::character varying, 'powerup_state'::character varying])::text[])))
);
CREATE SEQUENCE bym.alliance_message_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_message_id_seq OWNED BY bym.alliance_message.id;
CREATE TABLE bym.alliance_outpost_event (
    id bigint NOT NULL,
    alliance_id integer NOT NULL,
    kind character varying(8) NOT NULL,
    source character varying(8) NOT NULL,
    user_id integer,
    user_name character varying(64) NOT NULL,
    other_user_id integer,
    other_name character varying(64),
    other_alliance_id integer,
    other_alliance_name character varying(64),
    world_id character varying(255),
    x integer NOT NULL,
    y integer NOT NULL,
    baseid character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.alliance_outpost_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_outpost_event_id_seq OWNED BY bym.alliance_outpost_event.id;
CREATE TABLE bym.alliance_pin (
    id integer NOT NULL,
    alliance_id integer NOT NULL,
    author_id integer,
    author_name character varying(64) NOT NULL,
    title character varying(80) NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    x integer,
    y integer,
    world_id character varying(255),
    sort integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    io_map smallint
);
CREATE SEQUENCE bym.alliance_pin_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_pin_id_seq OWNED BY bym.alliance_pin.id;
CREATE TABLE bym.alliance_powerup (
    alliance_id integer NOT NULL,
    powerup character varying(255) NOT NULL,
    active boolean DEFAULT false NOT NULL,
    end_time integer NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    tier smallint DEFAULT 1 NOT NULL,
    plan_at integer,
    plan_tier smallint,
    plan_by integer,
    target integer,
    plan_target integer,
    CONSTRAINT alliance_powerup_type_check CHECK (((powerup)::text = ANY ((ARRAY['ap_armament'::character varying, 'ap_conquest'::character varying, 'ap_declarewar'::character varying, 'ap_harvestmoon'::character varying, 'ap_buildersguild'::character varying, 'ap_bloodoath'::character varying, 'ap_intelnetwork'::character varying])::text[])))
);
CREATE TABLE bym.alliance_relationship (
    alliance_id integer NOT NULL,
    target_alliance_id integer NOT NULL,
    relationship integer NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT alliance_relationship_not_self_check CHECK ((alliance_id <> target_alliance_id)),
    CONSTRAINT alliance_relationship_value_check CHECK ((relationship = ANY (ARRAY['-1'::integer, 0, 1])))
);
CREATE TABLE bym.save (
    basesaveid integer NOT NULL,
    baseid character varying(255) DEFAULT '0'::character varying NOT NULL,
    cell_cellid integer,
    homebaseid bigint DEFAULT '0'::bigint NOT NULL,
    userid integer NOT NULL,
    saveuserid integer NOT NULL,
    attackid integer DEFAULT 0 NOT NULL,
    id integer DEFAULT 0 NOT NULL,
    baseid_inferno integer DEFAULT 0 NOT NULL,
    wmid integer DEFAULT 0 NOT NULL,
    type character varying(255) DEFAULT 'main'::character varying NOT NULL,
    createtime integer NOT NULL,
    savetime integer DEFAULT 0 NOT NULL,
    seed integer DEFAULT 0 NOT NULL,
    bookmarked integer DEFAULT 0 NOT NULL,
    fan integer DEFAULT 0 NOT NULL,
    emailshared integer DEFAULT 0 NOT NULL,
    unreadmessages integer DEFAULT 0 NOT NULL,
    giftsentcount integer DEFAULT 0 NOT NULL,
    canattack boolean DEFAULT false NOT NULL,
    fbid character varying(255),
    fortifycellid integer DEFAULT 0 NOT NULL,
    name character varying(255) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    catapult integer DEFAULT 0 NOT NULL,
    flinger integer DEFAULT 0 NOT NULL,
    destroyed integer DEFAULT 0 NOT NULL,
    damage integer DEFAULT 0 NOT NULL,
    locked integer DEFAULT 0 NOT NULL,
    points character varying(255) DEFAULT '0'::character varying NOT NULL,
    basevalue character varying(255) DEFAULT '0'::character varying NOT NULL,
    tutorialstage integer DEFAULT 0 NOT NULL,
    protected integer DEFAULT 0 NOT NULL,
    lastupdate integer DEFAULT 0 NOT NULL,
    usemap integer DEFAULT 0 NOT NULL,
    credits integer NOT NULL,
    champion jsonb DEFAULT '[]'::jsonb NOT NULL,
    empiredestroyed integer DEFAULT 0 NOT NULL,
    worldid character varying(255),
    mapversion integer DEFAULT 1 NOT NULL,
    mr2upgraded boolean DEFAULT false NOT NULL,
    event_score integer DEFAULT 0 NOT NULL,
    chatenabled integer DEFAULT 0 NOT NULL,
    relationship integer DEFAULT 0 NOT NULL,
    timeplayed integer DEFAULT 0 NOT NULL,
    version integer DEFAULT 128 NOT NULL,
    clienttime integer DEFAULT 0 NOT NULL,
    baseseed integer DEFAULT 0 NOT NULL,
    healtime integer DEFAULT 0 NOT NULL,
    empirevalue integer DEFAULT 0 NOT NULL,
    basename character varying(255) DEFAULT 'basename'::character varying NOT NULL,
    over integer DEFAULT 0 NOT NULL,
    protect integer DEFAULT 0 NOT NULL,
    lastattackername character varying(255),
    purchasecomplete integer DEFAULT 0 NOT NULL,
    cantmovetill integer,
    attacks jsonb NOT NULL,
    buildingkeydata jsonb,
    buildinghealthdata jsonb,
    buildingdata jsonb,
    researchdata jsonb,
    stats jsonb,
    academy jsonb,
    rewards jsonb,
    aiattacks jsonb,
    monsters jsonb,
    resources jsonb,
    iresources jsonb,
    lockerdata jsonb,
    events jsonb,
    inventory jsonb,
    monsterbaiter jsonb,
    loot jsonb,
    attackreport text,
    storedata jsonb,
    coords jsonb,
    quests jsonb,
    player jsonb,
    krallen jsonb,
    siege jsonb,
    buildingresources jsonb,
    mushrooms jsonb,
    frontpage jsonb,
    takeover_date timestamp with time zone NOT NULL,
    created_at timestamp with time zone NOT NULL,
    lastupdate_at timestamp with time zone NOT NULL,
    attackloot jsonb,
    lootreport jsonb,
    attackersiege jsonb,
    monsterupdate jsonb,
    savetemplate jsonb,
    updates jsonb,
    effects jsonb,
    homebase jsonb,
    outposts jsonb,
    wmstatus jsonb,
    chatservers jsonb,
    achieved jsonb,
    gifts jsonb,
    sentinvites jsonb,
    sentgifts jsonb,
    fbpromos jsonb,
    io_terrain character varying(24),
    CONSTRAINT save_credits_check CHECK ((credits >= 0))
);
CREATE TABLE bym."user" (
    userid integer NOT NULL,
    save_basesaveid integer,
    infernosave_basesaveid integer,
    username character varying(255) NOT NULL,
    username_changed_at timestamp with time zone,
    banned boolean DEFAULT false NOT NULL,
    shiny_locked boolean DEFAULT false NOT NULL,
    email character varying(255) NOT NULL,
    password character varying(255) NOT NULL,
    discord_verified boolean DEFAULT false NOT NULL,
    discord_id character varying(255),
    discord_tag character varying(255),
    discord_avatar_checked_at timestamp with time zone,
    last_name character varying(255) DEFAULT ''::character varying NOT NULL,
    reset_token character varying(255) DEFAULT ''::character varying NOT NULL,
    pic_square character varying(255),
    timeplayed integer DEFAULT 0 NOT NULL,
    stats jsonb,
    friendcount integer DEFAULT 0 NOT NULL,
    sessioncount integer DEFAULT 0 NOT NULL,
    addtime integer DEFAULT 100 NOT NULL,
    bookmarks jsonb,
    blocked_users jsonb NOT NULL,
    sendgift integer DEFAULT 0 NOT NULL,
    sendinvite integer DEFAULT 0 NOT NULL,
    alliance_id integer,
    alliance_role character varying(255),
    referral_code character varying(16),
    referred_by integer,
    referral_credited boolean DEFAULT false NOT NULL,
    referral_notice character varying(400),
    registration_ip character varying(64),
    last_ip character varying(64),
    login_streak integer DEFAULT 0 NOT NULL,
    login_last_claim character varying(10),
    player_kits jsonb,
    ban_reason character varying(400),
    gauntlet jsonb,
    referral_result character varying(16),
    referral_barred boolean DEFAULT false NOT NULL,
    referral_barred_reason character varying(400),
    hfo jsonb,
    chat_mod boolean DEFAULT false NOT NULL,
    alliance_joined_at timestamp with time zone,
    fmi jsonb,
    io_trophies jsonb,
    io_dave jsonb,
    login_savers integer DEFAULT 0 NOT NULL,
    admin_role character varying(16),
    appear_offline boolean DEFAULT false NOT NULL,
    io_tot jsonb,
    io_shop jsonb,
    outpost_layouts jsonb,
    io_devil jsonb,
    io_mr3_bookmarks jsonb,
    CONSTRAINT user_admin_role_check CHECK (((admin_role IS NULL) OR ((admin_role)::text = ANY ((ARRAY['owner'::character varying, 'admin'::character varying, 'support'::character varying])::text[]))))
);
CREATE TABLE bym.world_map_cell (
    cellid integer NOT NULL,
    baseid character varying(255) NOT NULL,
    map_version integer DEFAULT 2 NOT NULL,
    uid integer NOT NULL,
    x integer NOT NULL,
    y integer NOT NULL,
    base_type integer NOT NULL,
    terrain_height integer DEFAULT 0 NOT NULL,
    destroyed_at timestamp with time zone,
    world_id character varying(255) NOT NULL
);
CREATE VIEW bym.alliance_stats AS
 SELECT alliance_id,
    member_count,
    empire_points,
    (rank() OVER (PARTITION BY world_id ORDER BY empire_points DESC))::integer AS world_rank,
    (rank() OVER (PARTITION BY map_version ORDER BY empire_points DESC))::integer AS global_rank,
    empire_value,
    (rank() OVER (PARTITION BY world_id ORDER BY empire_value DESC))::integer AS value_world_rank,
    (rank() OVER (PARTITION BY map_version ORDER BY empire_value DESC))::integer AS value_global_rank
   FROM ( SELECT a.id AS alliance_id,
            a.world_id,
            a.map_version,
            (count(u.userid))::integer AS member_count,
            (COALESCE(sum((
                CASE
                    WHEN ((s.points)::text ~ '^[0-9]{1,15}(\.[0-9]+)?$'::text) THEN (s.points)::numeric
                    ELSE (0)::numeric
                END +
                CASE
                    WHEN ((s.basevalue)::text ~ '^[0-9]{1,15}(\.[0-9]+)?$'::text) THEN (s.basevalue)::numeric
                    ELSE (0)::numeric
                END)), (0)::numeric))::bigint AS empire_points,
            (COALESCE(sum(v.value), (0)::numeric))::bigint AS empire_value
           FROM (((bym.alliance a
             LEFT JOIN bym."user" u ON ((u.alliance_id = a.id)))
             LEFT JOIN bym.save s ON (((u.save_basesaveid = s.basesaveid) AND ((s.type)::text = 'main'::text))))
             LEFT JOIN LATERAL ( SELECT sum((cs.empirevalue)::numeric) AS value
                   FROM (bym.world_map_cell c
                     JOIN bym.save cs ON ((cs.cell_cellid = c.cellid)))
                  WHERE ((c.uid = u.userid) AND (c.map_version = a.map_version) AND (c.destroyed_at IS NULL) AND (c.base_type >= 2))) v ON (true))
          GROUP BY a.id, a.world_id, a.map_version) totals;
CREATE TABLE bym.alliance_war (
    id integer NOT NULL,
    a_id integer NOT NULL,
    b_id integer NOT NULL,
    a_name character varying(64) DEFAULT ''::character varying NOT NULL,
    b_name character varying(64) DEFAULT ''::character varying NOT NULL,
    a_crest character varying(32),
    b_crest character varying(32),
    a_image integer DEFAULT 1 NOT NULL,
    b_image integer DEFAULT 1 NOT NULL,
    tier smallint DEFAULT 1 NOT NULL,
    started_at integer NOT NULL,
    ends_at integer NOT NULL,
    ended_at integer,
    a_score integer DEFAULT 0 NOT NULL,
    b_score integer DEFAULT 0 NOT NULL,
    status character varying(12) DEFAULT 'running'::character varying NOT NULL,
    a_members jsonb DEFAULT '[]'::jsonb NOT NULL,
    b_members jsonb DEFAULT '[]'::jsonb NOT NULL,
    a_stance smallint DEFAULT 0 NOT NULL,
    b_stance smallint DEFAULT 0 NOT NULL,
    started_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.alliance_war_attack (
    id integer NOT NULL,
    war_id integer NOT NULL,
    side character(1) NOT NULL,
    attacker_userid integer NOT NULL,
    attacker_name character varying(255) DEFAULT ''::character varying NOT NULL,
    defender_userid integer NOT NULL,
    defender_name character varying(255) DEFAULT ''::character varying NOT NULL,
    yard_type character varying(12) DEFAULT 'main'::character varying NOT NULL,
    damage smallint DEFAULT 0 NOT NULL,
    points smallint DEFAULT 0 NOT NULL,
    attack_log_id integer,
    at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.alliance_war_attack_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_war_attack_id_seq OWNED BY bym.alliance_war_attack.id;
CREATE SEQUENCE bym.alliance_war_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_war_id_seq OWNED BY bym.alliance_war.id;
CREATE TABLE bym.alliance_war_prize (
    id integer NOT NULL,
    war_id integer NOT NULL,
    userid integer NOT NULL,
    share real DEFAULT 0 NOT NULL,
    amounts jsonb DEFAULT '{}'::jsonb NOT NULL,
    left_over jsonb DEFAULT '{}'::jsonb NOT NULL,
    message_id character varying(40),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    collected_at timestamp with time zone
);
CREATE SEQUENCE bym.alliance_war_prize_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.alliance_war_prize_id_seq OWNED BY bym.alliance_war_prize.id;
CREATE TABLE bym.api_consumer (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    key_prefix character varying(32) NOT NULL,
    key_hash character varying(64) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone
);
CREATE SEQUENCE bym.api_consumer_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.api_consumer_id_seq OWNED BY bym.api_consumer.id;
CREATE TABLE bym.arcade_ghost (
    game character varying(16) NOT NULL,
    user_id integer NOT NULL,
    score integer NOT NULL,
    seed integer DEFAULT 0 NOT NULL,
    data text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.arcade_score (
    user_id integer NOT NULL,
    game character varying(16) NOT NULL,
    mode character varying(16) NOT NULL,
    period character varying(10) DEFAULT ''::character varying NOT NULL,
    best integer DEFAULT 0 NOT NULL,
    best2 integer DEFAULT 0 NOT NULL,
    runs integer DEFAULT 0 NOT NULL,
    wins integer DEFAULT 0 NOT NULL,
    losses integer DEFAULT 0 NOT NULL,
    best_at timestamp with time zone DEFAULT now() NOT NULL,
    last_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.arcade_siege (
    id integer NOT NULL,
    kind character varying(8) NOT NULL,
    day character varying(10) NOT NULL,
    challenger integer NOT NULL,
    rival integer,
    seed integer NOT NULL,
    state character varying(12) DEFAULT 'open'::character varying NOT NULL,
    challenger_result jsonb,
    rival_result jsonb,
    winner integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.arcade_siege_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.arcade_siege_id_seq OWNED BY bym.arcade_siege.id;
CREATE TABLE bym.attack_logs (
    id integer NOT NULL,
    attacker_userid integer NOT NULL,
    attacker_username character varying(255) NOT NULL,
    attacker_pic_square character varying(255),
    defender_userid integer NOT NULL,
    defender_username character varying(255) NOT NULL,
    defender_pic_square character varying(255),
    type character varying(255) NOT NULL,
    x integer,
    y integer,
    loot jsonb,
    attackreport jsonb,
    attacktime timestamp with time zone NOT NULL,
    baseid character varying(255),
    level integer,
    damage integer DEFAULT 0 NOT NULL,
    destroyed integer DEFAULT 0 NOT NULL,
    ended boolean DEFAULT false NOT NULL,
    endtime timestamp with time zone
);
CREATE SEQUENCE bym.attack_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.attack_logs_id_seq OWNED BY bym.attack_logs.id;
CREATE TABLE bym.bug_report (
    id integer NOT NULL,
    fingerprint character varying(40) NOT NULL,
    title character varying(500) NOT NULL,
    details text NOT NULL,
    context text DEFAULT ''::text NOT NULL,
    count integer DEFAULT 1 NOT NULL,
    users jsonb,
    user_count integer DEFAULT 0 NOT NULL,
    last_build character varying(32) DEFAULT ''::character varying NOT NULL,
    first_seen timestamp with time zone DEFAULT now() NOT NULL,
    last_seen timestamp with time zone DEFAULT now() NOT NULL,
    status character varying(8) DEFAULT 'open'::character varying NOT NULL,
    fixed_at timestamp with time zone
);
CREATE SEQUENCE bym.bug_report_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.bug_report_id_seq OWNED BY bym.bug_report.id;
CREATE TABLE bym.casino_bet (
    id bigint NOT NULL,
    user_id integer NOT NULL,
    request_id character varying(64) NOT NULL,
    game character varying(16) NOT NULL,
    round_id bigint,
    stake integer NOT NULL,
    payout integer DEFAULT 0 NOT NULL,
    multiplier numeric(10,2) DEFAULT 0 NOT NULL,
    outcome jsonb DEFAULT '{}'::jsonb NOT NULL,
    seed_hash character varying(64),
    client_seed character varying(64),
    nonce integer,
    status character varying(12) DEFAULT 'settled'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    settled_at timestamp with time zone,
    luck numeric(6,4) DEFAULT 0 NOT NULL,
    lucky boolean DEFAULT false NOT NULL,
    CONSTRAINT casino_bet_game_check CHECK (((game)::text = ANY ((ARRAY['magmadrop'::character varying, 'roulette'::character varying, 'bonepile'::character varying, 'ascent'::character varying, 'slots'::character varying, 'derby'::character varying, 'scratch'::character varying, 'fortune'::character varying, 'favor'::character varying, 'dice'::character varying, 'blackjack'::character varying, 'hilo'::character varying, 'deal'::character varying])::text[]))),
    CONSTRAINT casino_bet_stake_check CHECK ((((stake > 0) OR (((game)::text = 'favor'::text) AND (stake = 0))) AND (payout >= 0))),
    CONSTRAINT casino_bet_status_check CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'settled'::character varying, 'refunded'::character varying])::text[])))
);
CREATE SEQUENCE bym.casino_bet_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.casino_bet_id_seq OWNED BY bym.casino_bet.id;
CREATE TABLE bym.casino_jackpot (
    id integer NOT NULL,
    pool numeric(20,4) NOT NULL,
    last_winner_user_id integer,
    last_won_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT casino_jackpot_id_check CHECK ((id = 1))
);
CREATE TABLE bym.casino_net (
    user_id integer NOT NULL,
    net bigint DEFAULT 0 NOT NULL
);
CREATE TABLE bym.casino_player (
    user_id integer NOT NULL,
    favor_day date,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.casino_round (
    id bigint NOT NULL,
    game character varying(16) NOT NULL,
    seed character varying(64) NOT NULL,
    seed_hash character varying(64) NOT NULL,
    params jsonb DEFAULT '{}'::jsonb NOT NULL,
    result jsonb,
    betting_opens_at timestamp with time zone NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone,
    status character varying(12) DEFAULT 'betting'::character varying NOT NULL,
    CONSTRAINT casino_round_game_check CHECK (((game)::text = ANY ((ARRAY['ascent'::character varying, 'derby'::character varying, 'dice'::character varying])::text[]))),
    CONSTRAINT casino_round_status_check CHECK (((status)::text = ANY ((ARRAY['betting'::character varying, 'running'::character varying, 'settled'::character varying])::text[])))
);
CREATE SEQUENCE bym.casino_round_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.casino_round_id_seq OWNED BY bym.casino_round.id;
CREATE TABLE bym.casino_seed (
    user_id integer NOT NULL,
    server_seed character varying(64) NOT NULL,
    server_seed_hash character varying(64) NOT NULL,
    client_seed character varying(64) NOT NULL,
    nonce integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.casino_seed_reveal (
    id integer NOT NULL,
    user_id integer NOT NULL,
    server_seed character varying(64) NOT NULL,
    server_seed_hash character varying(64) NOT NULL,
    client_seed character varying(64) NOT NULL,
    nonces integer NOT NULL,
    revealed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.casino_seed_reveal_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.casino_seed_reveal_id_seq OWNED BY bym.casino_seed_reveal.id;
CREATE TABLE bym.casino_session (
    id bigint NOT NULL,
    user_id integer NOT NULL,
    game character varying(16) NOT NULL,
    bet_id bigint NOT NULL,
    stake integer NOT NULL,
    config jsonb DEFAULT '{}'::jsonb NOT NULL,
    layout jsonb DEFAULT '{}'::jsonb NOT NULL,
    revealed jsonb DEFAULT '[]'::jsonb NOT NULL,
    status character varying(12) DEFAULT 'open'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT casino_session_status_check CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'won'::character varying, 'lost'::character varying, 'refunded'::character varying])::text[])))
);
CREATE SEQUENCE bym.casino_session_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.casino_session_id_seq OWNED BY bym.casino_session.id;
CREATE TABLE bym.cheat_report (
    id integer NOT NULL,
    userid integer NOT NULL,
    username text DEFAULT ''::text NOT NULL,
    rule text NOT NULL,
    count integer DEFAULT 1 NOT NULL,
    refused integer DEFAULT 0 NOT NULL,
    first_at timestamp with time zone DEFAULT now() NOT NULL,
    last_at timestamp with time zone DEFAULT now() NOT NULL,
    evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
    samples jsonb DEFAULT '[]'::jsonb NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    reviewed_by text,
    reviewed_at timestamp with time zone
);
CREATE SEQUENCE bym.cheat_report_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.cheat_report_id_seq OWNED BY bym.cheat_report.id;
CREATE TABLE bym.crucible_day (
    user_id integer NOT NULL,
    day date NOT NULL,
    given bigint DEFAULT 0 NOT NULL,
    pours integer DEFAULT 0 NOT NULL
);
CREATE TABLE bym.gauntlet_claim (
    userid integer NOT NULL,
    month character varying(7) NOT NULL,
    stage smallint NOT NULL,
    shiny integer NOT NULL,
    r1 bigint NOT NULL,
    r2 bigint NOT NULL,
    r3 bigint NOT NULL,
    r4 bigint NOT NULL,
    claimed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.hfo_claim (
    userid integer NOT NULL,
    wave smallint NOT NULL,
    shiny integer NOT NULL,
    claimed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.io_design (
    kind character varying(16) NOT NULL,
    key character varying(32) NOT NULL,
    buildingdata jsonb NOT NULL,
    updated_by character varying(64),
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    monsters jsonb,
    academy jsonb
);
CREATE TABLE bym.io_jobs (
    userid integer NOT NULL,
    baseid text NOT NULL,
    data jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.io_mr3_layouts (
    userid integer NOT NULL,
    kind integer NOT NULL,
    level integer NOT NULL,
    slots jsonb DEFAULT '[]'::jsonb NOT NULL
);
CREATE TABLE bym.io_mr3_reset_backup (
    id integer NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    what text NOT NULL,
    data jsonb
);
CREATE SEQUENCE bym.io_mr3_reset_backup_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.io_mr3_reset_backup_id_seq OWNED BY bym.io_mr3_reset_backup.id;
CREATE TABLE bym.io_mr3_wild (
    world text NOT NULL,
    x integer NOT NULL,
    y integer NOT NULL,
    ox integer NOT NULL,
    oy integer NOT NULL,
    tribe integer NOT NULL,
    variant integer DEFAULT 0 NOT NULL,
    level integer NOT NULL,
    down_at timestamp with time zone,
    moved_at timestamp with time zone
);
CREATE TABLE bym.io_yard_help (
    id integer NOT NULL,
    baseid text NOT NULL,
    buildingid integer NOT NULL,
    kind text NOT NULL,
    lvl integer DEFAULT 0 NOT NULL,
    helper_userid integer NOT NULL,
    helper_name text DEFAULT ''::text NOT NULL,
    owner_userid integer NOT NULL,
    applied boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.io_yard_help_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.io_yard_help_id_seq OWNED BY bym.io_yard_help.id;
CREATE TABLE bym.job_run (
    job character varying(255) NOT NULL,
    period character varying(255) NOT NULL,
    ran_at timestamp with time zone NOT NULL
);
CREATE TABLE bym.maproom (
    userid integer NOT NULL,
    tribedata jsonb,
    neighbors jsonb NOT NULL,
    neighbors_last_calculated timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    lastupdate_at timestamp with time zone NOT NULL
);
CREATE TABLE bym.maproom_inferno (
    userid integer NOT NULL,
    tribedata jsonb,
    neighbors jsonb NOT NULL,
    neighbors_last_calculated timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    lastupdate_at timestamp with time zone NOT NULL
);
CREATE SEQUENCE bym.maproom_inferno_userid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.maproom_inferno_userid_seq OWNED BY bym.maproom_inferno.userid;
CREATE SEQUENCE bym.maproom_userid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.maproom_userid_seq OWNED BY bym.maproom.userid;
CREATE TABLE bym.message (
    id character varying(255) NOT NULL,
    threadid integer NOT NULL,
    updatetime integer NOT NULL,
    userid integer NOT NULL,
    targetid integer NOT NULL,
    messagetype character varying(255) NOT NULL,
    user_unread integer NOT NULL,
    target_unread integer NOT NULL,
    message character varying(580),
    subject character varying(255) NOT NULL,
    reportid character varying(255) DEFAULT '0'::character varying NOT NULL,
    migratestate character varying(255),
    coords jsonb,
    worldid character varying(255),
    baseid character varying(255),
    created_at timestamp with time zone NOT NULL
);
CREATE TABLE bym.mikro_orm_migrations (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    executed_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP(6) NOT NULL
);
CREATE SEQUENCE bym.mikro_orm_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.mikro_orm_migrations_id_seq OWNED BY bym.mikro_orm_migrations.id;
CREATE TABLE bym.pet (
    id integer NOT NULL,
    user_id integer NOT NULL,
    monster character varying(16) NOT NULL,
    "out" boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name character varying(32),
    big boolean DEFAULT false NOT NULL,
    coat character varying(16),
    tag character varying(8)
);
CREATE SEQUENCE bym.pet_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.pet_id_seq OWNED BY bym.pet.id;
CREATE TABLE bym.player_feedback (
    id integer NOT NULL,
    kind text NOT NULL,
    status text DEFAULT 'new'::text NOT NULL,
    userid integer NOT NULL,
    username text DEFAULT ''::text NOT NULL,
    staff_role text,
    text text NOT NULL,
    how_often text DEFAULT ''::text NOT NULL,
    subject text DEFAULT ''::text NOT NULL,
    target text DEFAULT ''::text NOT NULL,
    highlight jsonb,
    place text DEFAULT ''::text NOT NULL,
    context text DEFAULT ''::text NOT NULL,
    build text DEFAULT ''::text NOT NULL,
    client text DEFAULT ''::text NOT NULL,
    shot text,
    picture text,
    reply text DEFAULT ''::text NOT NULL,
    reply_at timestamp with time zone,
    reply_seen boolean DEFAULT true NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    handled_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.player_feedback_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.player_feedback_id_seq OWNED BY bym.player_feedback.id;
CREATE TABLE bym.player_log (
    id integer NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    userid integer NOT NULL,
    username character varying(64) DEFAULT ''::character varying NOT NULL,
    action character varying(32) NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL
);
CREATE SEQUENCE bym.player_log_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.player_log_id_seq OWNED BY bym.player_log.id;
CREATE TABLE bym.player_log_save (
    log_id integer NOT NULL,
    baseid character varying(64) NOT NULL,
    "row" jsonb NOT NULL
);
CREATE TABLE bym.quest_progress (
    userid integer NOT NULL,
    counters jsonb DEFAULT '{}'::jsonb NOT NULL,
    claimed jsonb DEFAULT '{}'::jsonb NOT NULL,
    daily jsonb DEFAULT '{}'::jsonb NOT NULL,
    forced jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.replay (
    id integer NOT NULL,
    key character varying(24) NOT NULL,
    attack_log_id integer,
    attacker_userid integer NOT NULL,
    attacker_name character varying(255) DEFAULT ''::character varying NOT NULL,
    defender_userid integer DEFAULT 0 NOT NULL,
    defender_name character varying(255) DEFAULT ''::character varying NOT NULL,
    baseid character varying(255) NOT NULL,
    yard_type character varying(32) DEFAULT 'main'::character varying NOT NULL,
    x integer,
    y integer,
    status character varying(16) DEFAULT 'recording'::character varying NOT NULL,
    yard jsonb,
    chunks jsonb DEFAULT '[]'::jsonb NOT NULL,
    data bytea,
    size integer DEFAULT 0 NOT NULL,
    duration integer DEFAULT 0 NOT NULL,
    damage integer DEFAULT 0 NOT NULL,
    imported boolean DEFAULT false NOT NULL,
    viewer_userid integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE bym.replay_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.replay_id_seq OWNED BY bym.replay.id;
CREATE TABLE bym.report (
    userid integer NOT NULL,
    username character varying(255) NOT NULL,
    discord_tag character varying(255),
    report jsonb,
    ban_reason jsonb,
    violations integer DEFAULT 0 NOT NULL,
    attack_violations integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone NOT NULL,
    lastupdate_at timestamp with time zone NOT NULL
);
CREATE SEQUENCE bym.report_userid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.report_userid_seq OWNED BY bym.report.userid;
CREATE SEQUENCE bym.save_basesaveid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.save_basesaveid_seq OWNED BY bym.save.basesaveid;
CREATE TABLE bym.stats_active (
    day date NOT NULL,
    who text NOT NULL
);
CREATE TABLE bym.stats_downtime (
    start_at integer NOT NULL,
    end_at integer NOT NULL,
    source text DEFAULT 'live'::text NOT NULL
);
CREATE TABLE bym.stats_sample (
    at integer NOT NULL,
    online integer NOT NULL,
    source text DEFAULT 'live'::text NOT NULL
);
CREATE TABLE bym.td2_profile (
    user_id integer NOT NULL,
    embers integer DEFAULT 0 NOT NULL,
    perks jsonb DEFAULT '{}'::jsonb NOT NULL,
    maps jsonb DEFAULT '{}'::jsonb NOT NULL,
    runs integer DEFAULT 0 NOT NULL,
    victories integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.td_score (
    user_id integer NOT NULL,
    best_wave integer DEFAULT 0 NOT NULL,
    best_kills integer DEFAULT 0 NOT NULL,
    runs integer DEFAULT 0 NOT NULL,
    best_at timestamp with time zone DEFAULT now() NOT NULL,
    last_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE bym.thread (
    id character varying(255) NOT NULL,
    threadid integer NOT NULL,
    userid integer NOT NULL,
    targetid integer NOT NULL,
    last_message_id character varying(255),
    messagecount integer NOT NULL,
    created_at timestamp with time zone NOT NULL
);
CREATE SEQUENCE bym.user_baseid_seq
    START WITH 1000
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
CREATE TABLE bym.user_login (
    id bigint NOT NULL,
    email character varying(255) NOT NULL,
    secret_hash character(64) NOT NULL,
    agent character varying(80),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);
CREATE SEQUENCE bym.user_login_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.user_login_id_seq OWNED BY bym.user_login.id;
CREATE TABLE bym.user_session (
    email character varying(255) NOT NULL,
    session_type character varying(16) NOT NULL,
    token_hash character(64) NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    agent character varying(80)
);
CREATE SEQUENCE bym.user_userid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.user_userid_seq OWNED BY bym."user".userid;
CREATE TABLE bym.world (
    uuid character varying(255) NOT NULL,
    name character varying(255) DEFAULT ''::character varying NOT NULL,
    player_count integer DEFAULT 0 NOT NULL,
    map_version integer DEFAULT 2 NOT NULL,
    created_at timestamp with time zone NOT NULL,
    lastupdate_at timestamp with time zone NOT NULL
);
CREATE SEQUENCE bym.world_map_cell_cellid_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE bym.world_map_cell_cellid_seq OWNED BY bym.world_map_cell.cellid;
ALTER TABLE ONLY bym.admin_log ALTER COLUMN id SET DEFAULT nextval('bym.admin_log_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance ALTER COLUMN id SET DEFAULT nextval('bym.alliance_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_invite ALTER COLUMN id SET DEFAULT nextval('bym.alliance_invite_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_message ALTER COLUMN id SET DEFAULT nextval('bym.alliance_message_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_outpost_event ALTER COLUMN id SET DEFAULT nextval('bym.alliance_outpost_event_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_pin ALTER COLUMN id SET DEFAULT nextval('bym.alliance_pin_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_war ALTER COLUMN id SET DEFAULT nextval('bym.alliance_war_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_war_attack ALTER COLUMN id SET DEFAULT nextval('bym.alliance_war_attack_id_seq'::regclass);
ALTER TABLE ONLY bym.alliance_war_prize ALTER COLUMN id SET DEFAULT nextval('bym.alliance_war_prize_id_seq'::regclass);
ALTER TABLE ONLY bym.api_consumer ALTER COLUMN id SET DEFAULT nextval('bym.api_consumer_id_seq'::regclass);
ALTER TABLE ONLY bym.arcade_siege ALTER COLUMN id SET DEFAULT nextval('bym.arcade_siege_id_seq'::regclass);
ALTER TABLE ONLY bym.attack_logs ALTER COLUMN id SET DEFAULT nextval('bym.attack_logs_id_seq'::regclass);
ALTER TABLE ONLY bym.bug_report ALTER COLUMN id SET DEFAULT nextval('bym.bug_report_id_seq'::regclass);
ALTER TABLE ONLY bym.casino_bet ALTER COLUMN id SET DEFAULT nextval('bym.casino_bet_id_seq'::regclass);
ALTER TABLE ONLY bym.casino_round ALTER COLUMN id SET DEFAULT nextval('bym.casino_round_id_seq'::regclass);
ALTER TABLE ONLY bym.casino_seed_reveal ALTER COLUMN id SET DEFAULT nextval('bym.casino_seed_reveal_id_seq'::regclass);
ALTER TABLE ONLY bym.casino_session ALTER COLUMN id SET DEFAULT nextval('bym.casino_session_id_seq'::regclass);
ALTER TABLE ONLY bym.cheat_report ALTER COLUMN id SET DEFAULT nextval('bym.cheat_report_id_seq'::regclass);
ALTER TABLE ONLY bym.io_mr3_reset_backup ALTER COLUMN id SET DEFAULT nextval('bym.io_mr3_reset_backup_id_seq'::regclass);
ALTER TABLE ONLY bym.io_yard_help ALTER COLUMN id SET DEFAULT nextval('bym.io_yard_help_id_seq'::regclass);
ALTER TABLE ONLY bym.maproom ALTER COLUMN userid SET DEFAULT nextval('bym.maproom_userid_seq'::regclass);
ALTER TABLE ONLY bym.maproom_inferno ALTER COLUMN userid SET DEFAULT nextval('bym.maproom_inferno_userid_seq'::regclass);
ALTER TABLE ONLY bym.mikro_orm_migrations ALTER COLUMN id SET DEFAULT nextval('bym.mikro_orm_migrations_id_seq'::regclass);
ALTER TABLE ONLY bym.pet ALTER COLUMN id SET DEFAULT nextval('bym.pet_id_seq'::regclass);
ALTER TABLE ONLY bym.player_feedback ALTER COLUMN id SET DEFAULT nextval('bym.player_feedback_id_seq'::regclass);
ALTER TABLE ONLY bym.player_log ALTER COLUMN id SET DEFAULT nextval('bym.player_log_id_seq'::regclass);
ALTER TABLE ONLY bym.replay ALTER COLUMN id SET DEFAULT nextval('bym.replay_id_seq'::regclass);
ALTER TABLE ONLY bym.report ALTER COLUMN userid SET DEFAULT nextval('bym.report_userid_seq'::regclass);
ALTER TABLE ONLY bym.save ALTER COLUMN basesaveid SET DEFAULT nextval('bym.save_basesaveid_seq'::regclass);
ALTER TABLE ONLY bym."user" ALTER COLUMN userid SET DEFAULT nextval('bym.user_userid_seq'::regclass);
ALTER TABLE ONLY bym.user_login ALTER COLUMN id SET DEFAULT nextval('bym.user_login_id_seq'::regclass);
ALTER TABLE ONLY bym.world_map_cell ALTER COLUMN cellid SET DEFAULT nextval('bym.world_map_cell_cellid_seq'::regclass);
ALTER TABLE ONLY bym.admin_log
    ADD CONSTRAINT admin_log_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.admin_test_snapshot
    ADD CONSTRAINT admin_test_snapshot_pkey PRIMARY KEY (userid);
ALTER TABLE ONLY bym.alliance_invite
    ADD CONSTRAINT alliance_invite_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_message
    ADD CONSTRAINT alliance_message_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_outpost_event
    ADD CONSTRAINT alliance_outpost_event_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_pin
    ADD CONSTRAINT alliance_pin_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance
    ADD CONSTRAINT alliance_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_powerup
    ADD CONSTRAINT alliance_powerup_pkey PRIMARY KEY (alliance_id, powerup);
ALTER TABLE ONLY bym.alliance_relationship
    ADD CONSTRAINT alliance_relationship_pkey PRIMARY KEY (alliance_id, target_alliance_id);
ALTER TABLE ONLY bym.alliance_war_attack
    ADD CONSTRAINT alliance_war_attack_attack_log_id_key UNIQUE (attack_log_id);
ALTER TABLE ONLY bym.alliance_war_attack
    ADD CONSTRAINT alliance_war_attack_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_war
    ADD CONSTRAINT alliance_war_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_war_prize
    ADD CONSTRAINT alliance_war_prize_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.alliance_war_prize
    ADD CONSTRAINT alliance_war_prize_war_id_userid_key UNIQUE (war_id, userid);
ALTER TABLE ONLY bym.api_consumer
    ADD CONSTRAINT api_consumer_key_hash_unique UNIQUE (key_hash);
ALTER TABLE ONLY bym.api_consumer
    ADD CONSTRAINT api_consumer_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.arcade_ghost
    ADD CONSTRAINT arcade_ghost_pkey PRIMARY KEY (game, user_id);
ALTER TABLE ONLY bym.arcade_score
    ADD CONSTRAINT arcade_score_pkey PRIMARY KEY (user_id, game, mode, period);
ALTER TABLE ONLY bym.arcade_siege
    ADD CONSTRAINT arcade_siege_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.attack_logs
    ADD CONSTRAINT attack_logs_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.bug_report
    ADD CONSTRAINT bug_report_fingerprint_key UNIQUE (fingerprint);
ALTER TABLE ONLY bym.bug_report
    ADD CONSTRAINT bug_report_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.casino_bet
    ADD CONSTRAINT casino_bet_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.casino_bet
    ADD CONSTRAINT casino_bet_request_unique UNIQUE (user_id, request_id);
ALTER TABLE ONLY bym.casino_jackpot
    ADD CONSTRAINT casino_jackpot_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.casino_net
    ADD CONSTRAINT casino_net_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY bym.casino_player
    ADD CONSTRAINT casino_player_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY bym.casino_round
    ADD CONSTRAINT casino_round_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.casino_seed
    ADD CONSTRAINT casino_seed_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY bym.casino_seed_reveal
    ADD CONSTRAINT casino_seed_reveal_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.casino_session
    ADD CONSTRAINT casino_session_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.cheat_report
    ADD CONSTRAINT cheat_report_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.crucible_day
    ADD CONSTRAINT crucible_day_pkey PRIMARY KEY (user_id, day);
ALTER TABLE ONLY bym.gauntlet_claim
    ADD CONSTRAINT gauntlet_claim_pkey PRIMARY KEY (userid, month, stage);
ALTER TABLE ONLY bym.hfo_claim
    ADD CONSTRAINT hfo_claim_pkey PRIMARY KEY (userid, wave);
ALTER TABLE ONLY bym.io_design
    ADD CONSTRAINT io_design_pkey PRIMARY KEY (kind, key);
ALTER TABLE ONLY bym.io_jobs
    ADD CONSTRAINT io_jobs_pkey PRIMARY KEY (userid, baseid);
ALTER TABLE ONLY bym.io_mr3_layouts
    ADD CONSTRAINT io_mr3_layouts_pkey PRIMARY KEY (userid, kind, level);
ALTER TABLE ONLY bym.io_mr3_reset_backup
    ADD CONSTRAINT io_mr3_reset_backup_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.io_mr3_wild
    ADD CONSTRAINT io_mr3_wild_pkey PRIMARY KEY (world, x, y);
ALTER TABLE ONLY bym.io_yard_help
    ADD CONSTRAINT io_yard_help_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.job_run
    ADD CONSTRAINT job_run_pkey PRIMARY KEY (job, period);
ALTER TABLE ONLY bym.maproom_inferno
    ADD CONSTRAINT maproom_inferno_pkey PRIMARY KEY (userid);
ALTER TABLE ONLY bym.maproom
    ADD CONSTRAINT maproom_pkey PRIMARY KEY (userid);
ALTER TABLE ONLY bym.message
    ADD CONSTRAINT message_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.mikro_orm_migrations
    ADD CONSTRAINT mikro_orm_migrations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.pet
    ADD CONSTRAINT pet_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.player_feedback
    ADD CONSTRAINT player_feedback_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.player_log
    ADD CONSTRAINT player_log_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.quest_progress
    ADD CONSTRAINT quest_progress_pkey PRIMARY KEY (userid);
ALTER TABLE ONLY bym.replay
    ADD CONSTRAINT replay_key_key UNIQUE (key);
ALTER TABLE ONLY bym.replay
    ADD CONSTRAINT replay_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.report
    ADD CONSTRAINT report_pkey PRIMARY KEY (userid);
ALTER TABLE ONLY bym.report
    ADD CONSTRAINT report_username_unique UNIQUE (username);
ALTER TABLE ONLY bym.save
    ADD CONSTRAINT save_cell_cellid_unique UNIQUE (cell_cellid);
ALTER TABLE ONLY bym.save
    ADD CONSTRAINT save_pkey PRIMARY KEY (basesaveid);
ALTER TABLE ONLY bym.stats_active
    ADD CONSTRAINT stats_active_pkey PRIMARY KEY (day, who);
ALTER TABLE ONLY bym.stats_downtime
    ADD CONSTRAINT stats_downtime_pkey PRIMARY KEY (start_at);
ALTER TABLE ONLY bym.stats_sample
    ADD CONSTRAINT stats_sample_pkey PRIMARY KEY (at);
ALTER TABLE ONLY bym.td2_profile
    ADD CONSTRAINT td2_profile_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY bym.td_score
    ADD CONSTRAINT td_score_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY bym.thread
    ADD CONSTRAINT thread_last_message_id_unique UNIQUE (last_message_id);
ALTER TABLE ONLY bym.thread
    ADD CONSTRAINT thread_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym.thread
    ADD CONSTRAINT thread_threadid_unique UNIQUE (threadid);
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_email_unique UNIQUE (email);
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_infernosave_basesaveid_unique UNIQUE (infernosave_basesaveid);
ALTER TABLE ONLY bym.user_login
    ADD CONSTRAINT user_login_pkey PRIMARY KEY (id);
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (userid);
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_save_basesaveid_unique UNIQUE (save_basesaveid);
ALTER TABLE ONLY bym.user_session
    ADD CONSTRAINT user_session_pkey PRIMARY KEY (email, session_type);
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_username_unique UNIQUE (username);
ALTER TABLE ONLY bym.world_map_cell
    ADD CONSTRAINT world_map_cell_pkey PRIMARY KEY (cellid);
ALTER TABLE ONLY bym.world
    ADD CONSTRAINT world_pkey PRIMARY KEY (uuid);
CREATE INDEX admin_log_at_idx ON bym.admin_log USING btree (at DESC);
CREATE INDEX alliance_invite_alliance_id_status_index ON bym.alliance_invite USING btree (alliance_id, status);
CREATE UNIQUE INDEX alliance_invite_pending_unique ON bym.alliance_invite USING btree (alliance_id, user_id) WHERE ((status)::text = 'pending'::text);
CREATE INDEX alliance_invite_user_id_status_index ON bym.alliance_invite USING btree (user_id, status);
CREATE INDEX alliance_leader_userid_index ON bym.alliance USING btree (leader_userid);
CREATE INDEX alliance_message_alliance_id_id_index ON bym.alliance_message USING btree (alliance_id, id);
CREATE INDEX alliance_message_target_alliance_id_index ON bym.alliance_message USING btree (target_alliance_id);
CREATE UNIQUE INDEX alliance_name_lower_idx ON bym.alliance USING btree (lower((name)::text));
CREATE INDEX alliance_outpost_event_idx ON bym.alliance_outpost_event USING btree (alliance_id, id DESC);
CREATE INDEX alliance_pin_alliance_idx ON bym.alliance_pin USING btree (alliance_id, expires_at);
CREATE INDEX alliance_relationship_target_alliance_id_index ON bym.alliance_relationship USING btree (target_alliance_id);
CREATE INDEX alliance_war_a_idx ON bym.alliance_war USING btree (a_id);
CREATE INDEX alliance_war_attack_war_idx ON bym.alliance_war_attack USING btree (war_id, id);
CREATE INDEX alliance_war_b_idx ON bym.alliance_war USING btree (b_id);
CREATE INDEX alliance_war_prize_user_idx ON bym.alliance_war_prize USING btree (userid);
CREATE INDEX alliance_war_status_idx ON bym.alliance_war USING btree (status);
CREATE INDEX arcade_ghost_score_idx ON bym.arcade_ghost USING btree (game, score DESC);
CREATE INDEX arcade_score_board_idx ON bym.arcade_score USING btree (game, mode, period, best DESC, best2 DESC);
CREATE INDEX arcade_siege_challenger_idx ON bym.arcade_siege USING btree (challenger, created_at DESC);
CREATE INDEX arcade_siege_rival_idx ON bym.arcade_siege USING btree (rival, created_at DESC);
CREATE INDEX attack_logs_attacker_userid_attacktime_index ON bym.attack_logs USING btree (attacker_userid, attacktime);
CREATE INDEX attack_logs_attacker_userid_baseid_index ON bym.attack_logs USING btree (attacker_userid, baseid);
CREATE INDEX attack_logs_defender_userid_attacktime_index ON bym.attack_logs USING btree (defender_userid, attacktime);
CREATE INDEX bug_report_last_seen_idx ON bym.bug_report USING btree (last_seen DESC);
CREATE INDEX casino_bet_created_idx ON bym.casino_bet USING btree (created_at);
CREATE INDEX casino_bet_jackpot_idx ON bym.casino_bet USING btree (id DESC) WHERE ((outcome ->> 'line'::text) = 'jackpot'::text);
CREATE INDEX casino_bet_ledger_idx ON bym.casino_bet USING btree (user_id, id) INCLUDE (game, status, stake, payout, settled_at);
CREATE INDEX casino_bet_round_idx ON bym.casino_bet USING btree (round_id, status) WHERE (round_id IS NOT NULL);
CREATE INDEX casino_bet_user_idx ON bym.casino_bet USING btree (user_id, created_at DESC);
CREATE INDEX casino_round_dice_table_idx ON bym.casino_round USING btree ((((params ->> 'table'::text))::integer), id DESC) WHERE ((game)::text = 'dice'::text);
CREATE INDEX casino_round_game_idx ON bym.casino_round USING btree (game, id DESC);
CREATE INDEX casino_round_open_idx ON bym.casino_round USING btree (game, id) WHERE ((status)::text <> 'settled'::text);
CREATE INDEX casino_seed_reveal_user_idx ON bym.casino_seed_reveal USING btree (user_id, revealed_at DESC);
CREATE INDEX casino_session_bet_idx ON bym.casino_session USING btree (bet_id);
CREATE UNIQUE INDEX casino_session_one_open_game ON bym.casino_session USING btree (user_id, game) WHERE ((status)::text = 'open'::text);
CREATE UNIQUE INDEX cheat_report_open ON bym.cheat_report USING btree (userid, rule) WHERE (status = 'open'::text);
CREATE INDEX cheat_report_status ON bym.cheat_report USING btree (status, last_at DESC);
CREATE INDEX idx_world_map_cell_uid ON bym.world_map_cell USING btree (uid);
CREATE INDEX idx_world_map_cell_world_map_version_xy ON bym.world_map_cell USING btree (world_id, map_version, x, y);
CREATE UNIQUE INDEX io_yard_help_once ON bym.io_yard_help USING btree (baseid, buildingid, kind, lvl, helper_userid);
CREATE INDEX io_yard_help_owner ON bym.io_yard_help USING btree (owner_userid, applied);
CREATE INDEX message_targetid_target_unread_index ON bym.message USING btree (targetid, target_unread);
CREATE INDEX message_threadid_index ON bym.message USING btree (threadid);
CREATE INDEX message_userid_user_unread_index ON bym.message USING btree (userid, user_unread);
CREATE INDEX pet_user_id_index ON bym.pet USING btree (user_id);
CREATE INDEX player_feedback_status ON bym.player_feedback USING btree (status, created_at DESC);
CREATE INDEX player_feedback_user ON bym.player_feedback USING btree (userid, created_at DESC);
CREATE INDEX player_log_save_log ON bym.player_log_save USING btree (log_id);
CREATE INDEX player_log_user_at ON bym.player_log USING btree (userid, at DESC);
CREATE INDEX replay_attack_log_index ON bym.replay USING btree (attack_log_id);
CREATE INDEX replay_defender_created_index ON bym.replay USING btree (defender_userid, created_at);
CREATE INDEX save_baseid_index ON bym.save USING btree (baseid);
CREATE INDEX save_cell_cellid_idx ON bym.save USING btree (cell_cellid);
CREATE UNIQUE INDEX save_one_main_per_user ON bym.save USING btree (userid) WHERE ((type)::text = 'main'::text);
CREATE INDEX save_saveuserid_type_wmid_idx ON bym.save USING btree (saveuserid, type, wmid);
CREATE INDEX save_type_index ON bym.save USING btree (type);
CREATE INDEX save_type_worldid_userid_index ON bym.save USING btree (type, worldid, userid);
CREATE INDEX save_userid_type_index ON bym.save USING btree (userid, type);
CREATE INDEX td_score_best_idx ON bym.td_score USING btree (best_wave DESC, best_kills DESC);
CREATE INDEX user_alliance_id_index ON bym."user" USING btree (alliance_id);
CREATE INDEX user_discord_id_index ON bym."user" USING btree (discord_id);
CREATE INDEX user_login_email_idx ON bym.user_login USING btree (email);
CREATE UNIQUE INDEX user_referral_code_unique ON bym."user" USING btree (referral_code);
CREATE INDEX user_referred_by_index ON bym."user" USING btree (referred_by);
CREATE INDEX world_map_cell_baseid_index ON bym.world_map_cell USING btree (baseid);
CREATE TRIGGER casino_net_delete AFTER DELETE ON bym.casino_bet REFERENCING OLD TABLE AS casino_net_old FOR EACH STATEMENT EXECUTE FUNCTION bym.casino_net_apply();
CREATE TRIGGER casino_net_insert AFTER INSERT ON bym.casino_bet REFERENCING NEW TABLE AS casino_net_new FOR EACH STATEMENT EXECUTE FUNCTION bym.casino_net_apply();
CREATE TRIGGER casino_net_update AFTER UPDATE ON bym.casino_bet REFERENCING OLD TABLE AS casino_net_old NEW TABLE AS casino_net_new FOR EACH STATEMENT EXECUTE FUNCTION bym.casino_net_apply();
ALTER TABLE ONLY bym.alliance_message
    ADD CONSTRAINT alliance_message_alliance_id_foreign FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_message
    ADD CONSTRAINT alliance_message_target_alliance_id_foreign FOREIGN KEY (target_alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_message
    ADD CONSTRAINT alliance_message_user_id_foreign FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_outpost_event
    ADD CONSTRAINT alliance_outpost_event_alliance_id_fkey FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_pin
    ADD CONSTRAINT alliance_pin_alliance_id_fkey FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_pin
    ADD CONSTRAINT alliance_pin_author_id_fkey FOREIGN KEY (author_id) REFERENCES bym."user"(userid) ON DELETE SET NULL;
ALTER TABLE ONLY bym.alliance_powerup
    ADD CONSTRAINT alliance_powerup_alliance_id_foreign FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_relationship
    ADD CONSTRAINT alliance_relationship_alliance_id_foreign FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_relationship
    ADD CONSTRAINT alliance_relationship_target_alliance_id_foreign FOREIGN KEY (target_alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_war_attack
    ADD CONSTRAINT alliance_war_attack_war_id_fkey FOREIGN KEY (war_id) REFERENCES bym.alliance_war(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_war_prize
    ADD CONSTRAINT alliance_war_prize_war_id_fkey FOREIGN KEY (war_id) REFERENCES bym.alliance_war(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.arcade_ghost
    ADD CONSTRAINT arcade_ghost_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.arcade_score
    ADD CONSTRAINT arcade_score_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.arcade_siege
    ADD CONSTRAINT arcade_siege_challenger_fkey FOREIGN KEY (challenger) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.arcade_siege
    ADD CONSTRAINT arcade_siege_rival_fkey FOREIGN KEY (rival) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_bet
    ADD CONSTRAINT casino_bet_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_net
    ADD CONSTRAINT casino_net_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_player
    ADD CONSTRAINT casino_player_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_seed_reveal
    ADD CONSTRAINT casino_seed_reveal_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_seed
    ADD CONSTRAINT casino_seed_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_session
    ADD CONSTRAINT casino_session_bet_id_fkey FOREIGN KEY (bet_id) REFERENCES bym.casino_bet(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.casino_session
    ADD CONSTRAINT casino_session_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_invite
    ADD CONSTRAINT fk_alliance_invite_alliance FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.alliance_invite
    ADD CONSTRAINT fk_alliance_invite_user FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT fk_user_alliance FOREIGN KEY (alliance_id) REFERENCES bym.alliance(id) ON DELETE SET NULL;
ALTER TABLE ONLY bym.gauntlet_claim
    ADD CONSTRAINT gauntlet_claim_userid_fkey FOREIGN KEY (userid) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.hfo_claim
    ADD CONSTRAINT hfo_claim_userid_fkey FOREIGN KEY (userid) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.player_log_save
    ADD CONSTRAINT player_log_save_log_id_fkey FOREIGN KEY (log_id) REFERENCES bym.player_log(id) ON DELETE CASCADE;
ALTER TABLE ONLY bym.quest_progress
    ADD CONSTRAINT quest_progress_userid_fkey FOREIGN KEY (userid) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.save
    ADD CONSTRAINT save_cell_cellid_foreign FOREIGN KEY (cell_cellid) REFERENCES bym.world_map_cell(cellid) ON DELETE SET NULL;
ALTER TABLE ONLY bym.td_score
    ADD CONSTRAINT td_score_user_id_fkey FOREIGN KEY (user_id) REFERENCES bym."user"(userid) ON DELETE CASCADE;
ALTER TABLE ONLY bym.thread
    ADD CONSTRAINT thread_last_message_id_foreign FOREIGN KEY (last_message_id) REFERENCES bym.message(id) ON DELETE SET NULL;
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_infernosave_basesaveid_foreign FOREIGN KEY (infernosave_basesaveid) REFERENCES bym.save(basesaveid) ON DELETE SET NULL;
ALTER TABLE ONLY bym."user"
    ADD CONSTRAINT user_save_basesaveid_foreign FOREIGN KEY (save_basesaveid) REFERENCES bym.save(basesaveid) ON DELETE SET NULL;
ALTER TABLE ONLY bym.world_map_cell
    ADD CONSTRAINT world_map_cell_world_id_foreign FOREIGN KEY (world_id) REFERENCES bym.world(uuid);
