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
#include <session/config/contacts.hpp>
#include <session/config/convo_info_volatile.hpp>
#include <session/config/groups/info.hpp>
#include <session/config/groups/keys.hpp>
#include <session/config/groups/members.hpp>
#include <session/config/user_groups.hpp>
#include <session/config/user_profile.hpp>
#include <session/session_encrypt.hpp>
#include <session/session_protocol.hpp>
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
