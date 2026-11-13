// Interop oracle: runs operations with the *official* libsession-util (the exact version bundled in
// libsession_util_nodejs v0.7.5, used by Session Desktop 1.18.3) so the web client's TypeScript
// implementation can be checked against it. All binary values are hex on the command line/output.
#include <oxenc/hex.h>
#include <sodium.h>

#include <chrono>
#include <fstream>
#include <sstream>
#include <iostream>
#include <session/attachments.hpp>
#include <session/blinding.hpp>
#include <session/config/community.hpp>
#include <session/config/contacts.hpp>
#include <session/config/convo_info_volatile.hpp>
#include <session/config/groups/info.hpp>
#include <session/config/groups/keys.hpp>
#include <session/config/groups/members.hpp>
#include <session/config/user_groups.hpp>
#include <session/config/user_profile.hpp>
#include <session/config/protos.hpp>
#include <session/session_encrypt.hpp>
#include <session/session_protocol.hpp>
#include <nlohmann/json.hpp>
#include <algorithm>
#include <map>
#include <memory>
#include <string>
#include <vector>

using namespace session;
using namespace session::config;

static std::vector<unsigned char> H(const std::string& h) {
    std::vector<unsigned char> v;
    oxenc::from_hex(h.begin(), h.end(), std::back_inserter(v));
    return v;
}
template <typename T>
static std::string X(const T& v) {
    return oxenc::to_hex(v.begin(), v.end());
}
static std::array<unsigned char, 64> sk_from_seed(const std::vector<unsigned char>& seed) {
    std::array<unsigned char, 32> pk;
    std::array<unsigned char, 64> sk;
    crypto_sign_ed25519_seed_keypair(pk.data(), sk.data(), seed.data());
    return sk;
}
static std::string sid_of(const std::array<unsigned char, 64>& sk) {
    std::array<unsigned char, 32> xpk;
    crypto_sign_ed25519_pk_to_curve25519(xpk.data(), sk.data() + 32);
    return "05" + X(xpk);
}
static std::span<const unsigned char> S(const std::vector<unsigned char>& v) {
    return {v.data(), v.size()};
}
static int64_t now_ms() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
                   std::chrono::system_clock::now().time_since_epoch())
            .count();
}

int main(int argc, char** argv) {
    if (sodium_init() < 0)
        return 2;
    if (argc < 2) {
        std::cerr << "usage: oracle <command> ...\n";
        return 2;
    }
    std::string cmd = argv[1];
    std::vector<std::string> a(argv + 2, argv + argc);
    for (auto& v : a) {
        if (!v.empty() && v[0] == '@') {  // read large values from a file
            std::ifstream f(v.substr(1));
            std::stringstream ss;
            ss << f.rdbuf();
            v = ss.str();
            while (!v.empty() && (v.back() == '\n' || v.back() == '\r')) v.pop_back();
        }
    }
    try {
        if (cmd == "encode1o1") {  // sender_seed recipient_sid ts content
            auto sk = sk_from_seed(H(a[0]));
            array_uc33 rcpt;
            auto r = H(a[1]);
            std::copy(r.begin(), r.end(), rcpt.begin());
            auto out = encode_for_1o1(
                    S(H(a[3])),
                    {sk.data(), 64},
                    std::chrono::milliseconds{std::stoll(a[2])},
                    rcpt,
                    std::nullopt);
            std::cout << "payload=" << X(out) << "\n";
        } else if (cmd == "blind15") {  // seed server_pk message
            auto sk = sk_from_seed(H(a[0]));
            auto spk = H(a[1]);
            auto [A, sec] = blind15_key_pair({sk.data(), 64}, S(spk));
            std::cout << "id=15" << X(A) << "\n";
            auto sig = blind15_sign({sk.data(), 64}, a[1], S(H(a[2])));
            std::cout << "sig=" << X(sig) << "\n";
            auto ids = blind15_id(sid_of(sk), a[1]);
            std::cout << "from_sid=" << ids[0] << "\n";
            std::cout << "from_sid=" << ids[1] << "\n";
        } else if (cmd == "blinded_encrypt") {  // sender_seed server_pk recipient_blinded_id message
            auto sk = sk_from_seed(H(a[0]));
            auto spk = H(a[1]);
            auto rcpt = H(a[2]);
            auto out = encrypt_for_blinded_recipient({sk.data(), 64}, S(spk), S(rcpt), S(H(a[3])));
            std::cout << "ciphertext=" << X(out) << "\n";
        } else if (cmd == "blinded_decrypt") {  // seed server_pk sender_id recipient_id ciphertext
            auto sk = sk_from_seed(H(a[0]));
            auto spk = H(a[1]);
            auto snd = H(a[2]);
            auto rcp = H(a[3]);
            auto [plain, sender] = decrypt_from_blinded_recipient({sk.data(), 64}, S(spk), S(snd), S(rcp), S(H(a[4])));
            std::cout << "plain=" << X(plain) << "\n";
            std::cout << "sender=" << sender << "\n";
        } else if (cmd == "community_inbox_encode") {  // sender_seed recipient_blinded_id server_pk content
            auto sk = sk_from_seed(H(a[0]));
            array_uc33 rcpt;
            auto r = H(a[1]);
            std::copy(r.begin(), r.end(), rcpt.begin());
            array_uc32 spk;
            auto p = H(a[2]);
            std::copy(p.begin(), p.end(), spk.begin());
            auto out = encode_for_community_inbox(S(H(a[3])), {sk.data(), 64}, rcpt, spk, std::nullopt);
            std::cout << "payload=" << X(out) << "\n";
        } else if (cmd == "community_encode") {  // content
            auto out = encode_for_community(S(H(a[0])), std::nullopt);
            std::cout << "payload=" << X(out) << "\n";
        } else if (cmd == "community_decode") {  // payload
            array_uc32 pro_pk{};
            auto d = decode_for_community(S(H(a[0])), std::chrono::sys_seconds{std::chrono::seconds{0}}, pro_pk);
            std::cout << "envelope=" << (d.envelope ? 1 : 0) << "\n";
            std::cout << "content=" << X(d.content_plaintext) << "\n";
        } else if (cmd == "community_url") {  // url
            auto [base, room, pk] = community::parse_partial_url(a[0]);
            std::cout << "base=" << base << "\n";
            std::cout << "room=" << room << "\n";
            std::cout << "room_norm=" << community::canonical_room(room) << "\n";
            std::cout << "pubkey=" << (pk ? X(*pk) : std::string{}) << "\n";
        } else if (cmd == "decode1o1") {  // recipient_seed payload
            auto sk = sk_from_seed(H(a[0]));
            std::span<const uint8_t> key{sk.data(), 64};
            DecodeEnvelopeKey keys{};
            keys.decrypt_keys = {&key, 1};
            array_uc32 pro_pk{};
            auto d = decode_envelope(keys, S(H(a[1])), pro_pk);
            std::cout << "sender=05" << X(d.sender_x25519_pubkey) << "\n";
            std::cout << "ts=" << d.envelope.timestamp.count() << "\n";
            std::cout << "content=" << X(d.content_plaintext) << "\n";
        } else if (cmd == "attenc") {  // seed domain data
            auto [enc, key] = attachment::encrypt(
                    std::as_bytes(S(H(a[0]))),
                    std::as_bytes(S(H(a[2]))),
                    static_cast<attachment::Domain>(std::stoi(a[1])),
                    true);
            std::cout << "enc=" << oxenc::to_hex(reinterpret_cast<const unsigned char*>(enc.data()),
                                                  reinterpret_cast<const unsigned char*>(enc.data()) + enc.size())
                      << "\n";
            std::cout << "key=" << oxenc::to_hex(reinterpret_cast<const unsigned char*>(key.data()),
                                                  reinterpret_cast<const unsigned char*>(key.data()) + key.size())
                      << "\n";
        } else if (cmd == "attdec") {  // key enc
            auto key = H(a[0]);
            auto enc = H(a[1]);
            auto dec = attachment::decrypt(
                    std::as_bytes(S(enc)),
                    std::span<const std::byte, 32>{reinterpret_cast<const std::byte*>(key.data()), 32});
            std::cout << "data=" << oxenc::to_hex(reinterpret_cast<const unsigned char*>(dec.data()),
                                                   reinterpret_cast<const unsigned char*>(dec.data()) + dec.size())
                      << "\n";
        } else if (cmd == "group_admin_create") {  // group_seed admin_seed name member_sid...
            auto gseed = H(a[0]);
            std::array<unsigned char, 32> gpk;
            std::array<unsigned char, 64> gsk;
            crypto_sign_ed25519_seed_keypair(gpk.data(), gsk.data(), gseed.data());
            auto ask = sk_from_seed(H(a[1]));
            groups::Info info{{gpk.data(), 32}, std::span<const unsigned char>{gsk.data(), 64}, std::nullopt};
            groups::Members members{{gpk.data(), 32}, std::span<const unsigned char>{gsk.data(), 64}, std::nullopt};
            groups::Keys keys{{ask.data(), 64}, {gpk.data(), 32}, std::span<const unsigned char>{gsk.data(), 64}, std::nullopt, info, members};
            info.set_name(a[2]);
            info.set_description("made by libsession");
            auto me = members.get_or_construct(sid_of(ask));
            me.admin = true;
            me.name = "Oracle Admin";
            members.set(me);
            for (size_t i = 3; i < a.size(); i++) {
                auto m = members.get_or_construct(a[i]);
                m.name = "Member" + std::to_string(i - 3);
                m.set_invite_sent();
                members.set(m);
            }
            auto kc = keys.rekey(info, members);
            std::cout << "keys=" << X(std::vector<unsigned char>(kc.begin(), kc.end())) << "\n";
            auto [iseq, ipush, iobs] = info.push();
            std::cout << "info=" << X(ipush.at(0)) << "\n";
            auto [mseq, mpush, mobs] = members.push();
            std::cout << "members=" << X(mpush.at(0)) << "\n";
            auto ek = keys.group_enc_key();
            std::cout << "enckey=" << X(std::vector<unsigned char>(ek.begin(), ek.end())) << "\n";
            for (size_t i = 3; i < a.size(); i++)
                std::cout << "auth_" << a[i] << "=" << X(keys.swarm_make_subaccount(a[i])) << "\n";
            std::string body = "hello from libsession";
            auto msg = keys.encrypt_message(std::span<const unsigned char>{reinterpret_cast<const unsigned char*>(body.data()), body.size()});
            std::cout << "msg=" << X(msg) << "\n";
        } else if (cmd == "group_member_load") {  // member_seed group_pk keys info members [msg...]
            auto msk = sk_from_seed(H(a[0]));
            auto gpk = H(a[1]);
            groups::Info info{S(gpk), std::nullopt, std::nullopt};
            groups::Members members{S(gpk), std::nullopt, std::nullopt};
            groups::Keys keys{{msk.data(), 64}, S(gpk), std::nullopt, std::nullopt, info, members};
            auto kd = H(a[2]);
            bool got = keys.load_key_message("keyhash1", S(kd), now_ms(), info, members);
            std::cout << "got_key=" << (got ? 1 : 0) << "\n";
            auto idata = H(a[3]);
            auto mdata = H(a[4]);
            std::vector<std::pair<std::string, std::span<const unsigned char>>> ic{{"ihash1", S(idata)}};
            std::vector<std::pair<std::string, std::span<const unsigned char>>> mc{{"mhash1", S(mdata)}};
            auto ig = info.merge(ic);
            auto mg = members.merge(mc);
            std::cout << "info_accepted=" << ig.size() << "\n";
            std::cout << "members_accepted=" << mg.size() << "\n";
            std::cout << "name=" << info.get_name().value_or("") << "\n";
            std::cout << "description=" << info.get_description().value_or("") << "\n";

            for (auto& m : members)
                std::cout << "member=" << m.session_id << ":" << m.name << ":" << (m.admin ? 1 : 0) << ":" << m.invite_status << "\n";
            for (size_t i = 5; i < a.size(); i++) {
                auto ct = H(a[i]);
                auto [sender, plain] = keys.decrypt_message(S(ct));
                std::cout << "msg_sender=" << sender << "\n";
                std::cout << "msg_plain=" << X(plain) << "\n";
            }
        } else if (cmd == "verify_subaccount") {  // group_id member_seed authdata
            auto msk = sk_from_seed(H(a[1]));
            auto ad = H(a[2]);
            bool ok = groups::Keys::swarm_verify_subaccount(a[0], {msk.data(), 64}, S(ad));
            std::cout << "valid=" << (ok ? 1 : 0) << "\n";
        } else if (cmd == "user_configs") {  // seed name contact_sid contact_name
            auto sk = sk_from_seed(H(a[0]));
            UserProfile up{{sk.data(), 64}, std::nullopt};
            up.set_name(a[1]);
            std::vector<unsigned char> key(32, 0x42);
            up.set_profile_pic("http://filev2.getsession.org/file/abcdef#d", key);
            auto [s1, p1, o1] = up.push();
            std::cout << "profile=" << X(p1.at(0)) << "\n";
            Contacts c{{sk.data(), 64}, std::nullopt};
            auto ct = c.get_or_construct(a[2]);
            ct.name = a[3];
            ct.nickname = "nick";
            ct.approved = true;
            ct.approved_me = true;
            c.set(ct);
            auto [s2, p2, o2] = c.push();
            std::cout << "contacts=" << X(p2.at(0)) << "\n";
        } else if (cmd == "config_script") {  // seed script.json
            // Runs a script of user config operations on one or more "devices" (config objects
            // with the same key), the way Session Desktop drives libsession through
            // libsession_util_nodejs, and prints one JSON line per operation.
            auto sk = sk_from_seed(H(a[0]));
            std::span<const unsigned char> skv{sk.data(), 64};
            auto script = nlohmann::json::parse(a[1]);
            std::map<std::string, std::unique_ptr<ConfigBase>> devs;
            std::map<std::string, std::pair<int64_t, std::vector<std::vector<unsigned char>>>> pushed;
            auto get = [&](const std::string& dev, int ns) -> ConfigBase& {
                auto& p = devs[dev + ":" + std::to_string(ns)];
                if (!p) {
                    if (ns == 2) p = std::make_unique<UserProfile>(skv, std::nullopt);
                    else if (ns == 3) p = std::make_unique<Contacts>(skv, std::nullopt);
                    else if (ns == 4) p = std::make_unique<ConvoInfoVolatile>(skv, std::nullopt);
                    else if (ns == 5) p = std::make_unique<UserGroups>(skv, std::nullopt);
                    else throw std::invalid_argument{"bad namespace"};
                }
                return *p;
            };
            auto now_s = [] {
                return std::chrono::duration_cast<std::chrono::seconds>(
                               std::chrono::system_clock::now().time_since_epoch())
                        .count();
            };
            // libsession_util_nodejs toPriority
            auto to_priority = [](int64_t np, int64_t cur) -> int { return np > 0 ? std::max<int64_t>(cur, 1) : np; };
            auto sorted = [](auto&& c) {
                std::vector<std::string> v(c.begin(), c.end());
                std::sort(v.begin(), v.end());
                return v;
            };
            int idx = 0;
            for (auto& op : script) {
                nlohmann::json out{{"i", idx++}};
                try {
                    std::string o = op.at("op");
                    auto& cfg = get(op.value("dev", std::string{"a"}), op.at("ns").get<int>());
                    std::string id = op.value("id", std::string{});
                    if (o == "push") {
                        auto [seqno, msgs, obs] = cfg.push();
                        std::vector<std::string> mh;
                        for (auto& m : msgs) mh.push_back(X(m));
                        out["seqno"] = seqno;
                        out["msgs"] = mh;
                        out["obsolete"] = sorted(obs);
                        if (op.contains("label")) pushed[op["label"]] = {seqno, msgs};
                    } else if (o == "confirm") {
                        std::string label = op.at("label");
                        auto& p = pushed.at(label);
                        std::unordered_set<std::string> hs;
                        for (size_t i = 0; i < p.second.size(); i++) hs.insert(label + "." + std::to_string(i));
                        cfg.confirm_pushed(p.first, hs);
                    } else if (o == "merge") {
                        std::vector<std::pair<std::string, std::vector<unsigned char>>> in;
                        for (auto& l : op.value("from", nlohmann::json::array())) {
                            std::string label = l;
                            auto& p = pushed.at(label);
                            for (size_t i = 0; i < p.second.size(); i++) in.emplace_back(label + "." + std::to_string(i), p.second[i]);
                        }
                        for (auto& e : op.value("hex", nlohmann::json::array())) in.emplace_back(e.at("hash"), H(e.at("data")));
                        out["good"] = sorted(cfg.merge(in));
                    } else if (o == "state") {
                        out["needs_push"] = cfg.needs_push();
                        out["curr"] = sorted(cfg.curr_hashes());
                        out["active"] = sorted(cfg.active_hashes());
                        out["dump"] = X(cfg.dump());
                    } else if (o == "set_name") {
                        out["t0"] = now_s();
                        dynamic_cast<UserProfile&>(cfg).set_name(op.at("name").get<std::string>());
                        out["t1"] = now_s();
                    } else if (o == "set_pic" || o == "set_reupload_pic") {
                        auto& up = dynamic_cast<UserProfile&>(cfg);
                        std::string url = op.value("url", std::string{});
                        auto key = H(op.value("key", std::string{}));
                        profile_pic pic{};
                        if (!url.empty() && !key.empty()) pic = profile_pic{url, std::span<const unsigned char>{key.data(), key.size()}};
                        out["t0"] = now_s();
                        if (o == "set_pic") up.set_profile_pic(pic);
                        else up.set_reupload_profile_pic(pic);
                        out["t1"] = now_s();
                    } else if (o == "nts_priority") {
                        auto& up = dynamic_cast<UserProfile&>(cfg);
                        up.set_nts_priority(to_priority(op.at("priority").get<int64_t>(), up.get_nts_priority()));
                    } else if (o == "nts_expiry") {
                        dynamic_cast<UserProfile&>(cfg).set_nts_expiry(std::chrono::seconds{op.at("seconds").get<int64_t>()});
                    } else if (o == "blinded_msgreqs") {  // UserConfigWrapper::setEnableBlindedMsgRequest
                        auto& up = dynamic_cast<UserProfile&>(cfg);
                        out["t0"] = now_s();
                        if (op.at("value").is_null()) up.set_blinded_msgreqs(std::nullopt);
                        else up.set_blinded_msgreqs(op.at("value").get<bool>());
                        out["t1"] = now_s();
                        auto v = up.get_blinded_msgreqs();
                        out["value"] = v ? nlohmann::json(*v) : nlohmann::json(nullptr);
                    } else if (o == "contact_set") {  // ContactsConfigWrapper::set
                        auto& c = dynamic_cast<Contacts&>(cfg);
                        auto contact = c.get_or_construct(id);
                        int64_t created = op.value("createdAtSeconds", int64_t{0});
                        if (contact.created == 0)
                            contact.created = created > 0 ? created : op.at("now").get<int64_t>();
                        contact.set_nickname(op.value("nickname", std::string{}));
                        contact.approved = op.value("approved", false);
                        contact.approved_me = op.value("approvedMe", false);
                        contact.blocked = op.value("blocked", false);
                        contact.priority = to_priority(op.value("priority", int64_t{0}), contact.priority);
                        std::string mode = op.value("expirationMode", std::string{"off"});
                        contact.exp_mode = mode == "deleteAfterRead" ? expiration_mode::after_read
                                         : mode == "deleteAfterSend" ? expiration_mode::after_send
                                                                     : expiration_mode::none;
                        contact.exp_timer = std::chrono::seconds{op.value("expirationTimerSeconds", int64_t{0})};
                        std::chrono::sys_seconds updated{std::chrono::seconds{op.value("profileUpdatedSeconds", int64_t{0})}};
                        if (contact.profile_updated.time_since_epoch().count() == 0 || contact.profile_updated < updated) {
                            contact.profile_updated = updated;
                            std::string name = op.value("name", std::string{});
                            if (!name.empty()) contact.set_name(name);
                            std::string url = op.value("url", std::string{});
                            auto key = H(op.value("key", std::string{}));
                            if (!url.empty() && !key.empty()) contact.profile_picture = profile_pic{url, std::span<const unsigned char>{key.data(), key.size()}};
                            else contact.profile_picture.clear();
                        }
                        c.set(contact);
                    } else if (o == "contact_erase") {
                        dynamic_cast<Contacts&>(cfg).erase(id);
                    } else if (o == "vol_1o1" || o == "vol_group") {  // set1o1 / setGroup
                        auto& v = dynamic_cast<ConvoInfoVolatile&>(cfg);
                        int64_t lr = op.value("lastRead", int64_t{0});
                        bool unread = op.value("unread", false);
                        if (o == "vol_1o1") {
                            auto c = v.get_or_construct_1to1(id);
                            if (lr > c.last_read) c.last_read = lr;
                            c.unread = unread;
                            v.set(c);
                        } else {
                            auto c = v.get_or_construct_group(id);
                            if (lr > c.last_read) c.last_read = lr;
                            c.unread = unread;
                            v.set(c);
                        }
                    } else if (o == "vol_community") {  // ConvoInfoVolatileWrapper::setCommunityByFullUrl
                        auto& v = dynamic_cast<ConvoInfoVolatile&>(cfg);
                        auto c = v.get_or_construct_community(op.at("url").get<std::string>());
                        int64_t lr = op.value("lastRead", int64_t{0});
                        if (lr > c.last_read) c.last_read = lr;
                        c.unread = op.value("unread", false);
                        v.set(c);
                    } else if (o == "vol_erase_community") {  // ConvoInfoVolatileWrapper::eraseCommunityByFullUrl
                        auto [base, room, pk] = community::parse_full_url(op.at("url").get<std::string>());
                        dynamic_cast<ConvoInfoVolatile&>(cfg).erase_community(base, room);
                    } else if (o == "vol_erase_1o1") {
                        dynamic_cast<ConvoInfoVolatile&>(cfg).erase_1to1(id);
                    } else if (o == "vol_erase_group") {
                        dynamic_cast<ConvoInfoVolatile&>(cfg).erase_group(id);
                    } else if (o == "group_set") {  // UserGroupsWrapper::setGroup
                        auto& ug = dynamic_cast<UserGroups&>(cfg);
                        auto g = ug.get_or_construct_group(id);
                        if (op.contains("priority")) g.priority = to_priority(op["priority"].get<int64_t>(), g.priority);
                        if (op.contains("joinedAtSeconds")) g.joined_at = op["joinedAtSeconds"].get<int64_t>();
                        if (g.joined_at > 9000000000) throw std::invalid_argument{"group.joined_at is too far in the future"};
                        if (op.contains("invitePending")) g.invited = op["invitePending"].get<bool>();
                        if (auto k = H(op.value("secretKey", std::string{})); !k.empty()) g.secretkey = k;
                        if (auto s = H(op.value("authData", std::string{})); !s.empty()) g.auth_data = s;
                        if (auto n = op.value("name", std::string{}); !n.empty()) g.name = n;
                        ug.set(g);
                    } else if (o == "group_kicked" || o == "group_destroyed" || o == "group_invited") {
                        auto& ug = dynamic_cast<UserGroups&>(cfg);
                        if (auto g = ug.get_group(id)) {
                            if (o == "group_kicked") g->mark_kicked();
                            else if (o == "group_destroyed") g->mark_destroyed();
                            else g->mark_invited();
                            ug.set(*g);
                        }
                    } else if (o == "group_erase") {
                        dynamic_cast<UserGroups&>(cfg).erase_group(id);
                    } else if (o == "community_set") {  // UserGroupsWrapper::setCommunityByFullUrl
                        auto& ug = dynamic_cast<UserGroups&>(cfg);
                        auto c = ug.get_or_construct_community(op.at("url").get<std::string>());
                        c.priority = to_priority(op.value("priority", int64_t{0}), c.priority);
                        ug.set(c);
                    } else if (o == "community_erase") {  // UserGroupsWrapper::eraseCommunityByFullUrl
                        auto [base, room, pk] = community::parse_full_url(op.at("url").get<std::string>());
                        dynamic_cast<UserGroups&>(cfg).erase_community(base, room);
                    } else {
                        throw std::invalid_argument{"unknown op " + o};
                    }
                } catch (const std::exception& e) {
                    out["error"] = e.what();
                }
                std::cout << out.dump() << "\n";
            }
        } else if (cmd == "wrap_config") {  // seed namespace seqno data
            auto sk = sk_from_seed(H(a[0]));
            auto data = H(a[3]);
            std::cout << X(protos::wrap_config({sk.data(), 64}, data, std::stoll(a[2]), static_cast<Namespace>(std::stoi(a[1])))) << "\n";
        } else {
            std::cerr << "unknown command\n";
            return 2;
        }
    } catch (const std::exception& e) {
        std::cout << "error=" << e.what() << "\n";
        return 1;
    }
    return 0;
}
