import * as $protobuf from "protobufjs";
import Long = require("long");

/** Namespace SessionProtos. */
export namespace SessionProtos {

    /**
     * Properties of an Envelope.
     * @deprecated Use SessionProtos.Envelope.$Properties instead.
     */
    interface IEnvelope extends SessionProtos.Envelope.$Properties {
    }

    /** Represents an Envelope. */
    class Envelope {

        /**
         * Constructs a new Envelope.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.Envelope.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** Envelope type. */
        type: SessionProtos.Envelope.Type;

        /** Envelope source. */
        source: string;

        /** Envelope sourceDevice. */
        sourceDevice: number;

        /** Envelope timestamp. */
        timestamp: number;

        /** Envelope content. */
        content: Uint8Array;

        /** Envelope serverTimestamp. */
        serverTimestamp: number;

        /** Envelope proSig. */
        proSig: Uint8Array;

        /**
         * Creates a new Envelope instance using the specified properties.
         * @param [properties] Properties to set
         * @returns Envelope instance
         */
        static create(properties: SessionProtos.Envelope.$Shape): SessionProtos.Envelope & SessionProtos.Envelope.$Shape;
        static create(properties?: SessionProtos.Envelope.$Properties): SessionProtos.Envelope;

        /**
         * Encodes the specified Envelope message. Does not implicitly {@link SessionProtos.Envelope.verify|verify} messages.
         * @param message Envelope message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.Envelope.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes an Envelope message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.Envelope & SessionProtos.Envelope.$Shape} Envelope
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.Envelope & SessionProtos.Envelope.$Shape;
    }

    namespace Envelope {

        /** Properties of an Envelope. */
        interface $Properties {

            /** Envelope type */
            type: SessionProtos.Envelope.Type;

            /** Envelope source */
            source?: (string|null);

            /** Envelope sourceDevice */
            sourceDevice?: (number|null);

            /** Envelope timestamp */
            timestamp: number;

            /** Envelope content */
            content?: (Uint8Array|null);

            /** Envelope serverTimestamp */
            serverTimestamp?: (number|null);

            /** Envelope proSig */
            proSig?: (Uint8Array|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of an Envelope. */
        type $Shape = SessionProtos.Envelope.$Properties;

        /** Type enum. */
        enum Type {

            /** SESSION_MESSAGE value */
            SESSION_MESSAGE = 6,

            /** CLOSED_GROUP_MESSAGE value */
            CLOSED_GROUP_MESSAGE = 7
        }
    }

    /**
     * Properties of a TypingMessage.
     * @deprecated Use SessionProtos.TypingMessage.$Properties instead.
     */
    interface ITypingMessage extends SessionProtos.TypingMessage.$Properties {
    }

    /** Represents a TypingMessage. */
    class TypingMessage {

        /**
         * Constructs a new TypingMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.TypingMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** TypingMessage timestamp. */
        timestamp: number;

        /** TypingMessage action. */
        action: SessionProtos.TypingMessage.Action;

        /**
         * Creates a new TypingMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns TypingMessage instance
         */
        static create(properties: SessionProtos.TypingMessage.$Shape): SessionProtos.TypingMessage & SessionProtos.TypingMessage.$Shape;
        static create(properties?: SessionProtos.TypingMessage.$Properties): SessionProtos.TypingMessage;

        /**
         * Encodes the specified TypingMessage message. Does not implicitly {@link SessionProtos.TypingMessage.verify|verify} messages.
         * @param message TypingMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.TypingMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a TypingMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.TypingMessage & SessionProtos.TypingMessage.$Shape} TypingMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.TypingMessage & SessionProtos.TypingMessage.$Shape;
    }

    namespace TypingMessage {

        /** Properties of a TypingMessage. */
        interface $Properties {

            /** TypingMessage timestamp */
            timestamp: number;

            /** TypingMessage action */
            action: SessionProtos.TypingMessage.Action;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a TypingMessage. */
        type $Shape = SessionProtos.TypingMessage.$Properties;

        /** Action enum. */
        enum Action {

            /** STARTED value */
            STARTED = 0,

            /** STOPPED value */
            STOPPED = 1
        }
    }

    /**
     * Properties of an UnsendRequest.
     * @deprecated Use SessionProtos.UnsendRequest.$Properties instead.
     */
    interface IUnsendRequest extends SessionProtos.UnsendRequest.$Properties {
    }

    /** Represents an UnsendRequest. */
    class UnsendRequest {

        /**
         * Constructs a new UnsendRequest.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.UnsendRequest.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** UnsendRequest timestamp. */
        timestamp: number;

        /** UnsendRequest author. */
        author: string;

        /**
         * Creates a new UnsendRequest instance using the specified properties.
         * @param [properties] Properties to set
         * @returns UnsendRequest instance
         */
        static create(properties: SessionProtos.UnsendRequest.$Shape): SessionProtos.UnsendRequest & SessionProtos.UnsendRequest.$Shape;
        static create(properties?: SessionProtos.UnsendRequest.$Properties): SessionProtos.UnsendRequest;

        /**
         * Encodes the specified UnsendRequest message. Does not implicitly {@link SessionProtos.UnsendRequest.verify|verify} messages.
         * @param message UnsendRequest message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.UnsendRequest.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes an UnsendRequest message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.UnsendRequest & SessionProtos.UnsendRequest.$Shape} UnsendRequest
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.UnsendRequest & SessionProtos.UnsendRequest.$Shape;
    }

    namespace UnsendRequest {

        /** Properties of an UnsendRequest. */
        interface $Properties {

            /** UnsendRequest timestamp */
            timestamp: number;

            /** UnsendRequest author */
            author: string;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of an UnsendRequest. */
        type $Shape = SessionProtos.UnsendRequest.$Properties;
    }

    /**
     * Properties of a MessageRequestResponse.
     * @deprecated Use SessionProtos.MessageRequestResponse.$Properties instead.
     */
    interface IMessageRequestResponse extends SessionProtos.MessageRequestResponse.$Properties {
    }

    /** Represents a MessageRequestResponse. */
    class MessageRequestResponse {

        /**
         * Constructs a new MessageRequestResponse.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.MessageRequestResponse.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** MessageRequestResponse isApproved. */
        isApproved: boolean;

        /** MessageRequestResponse profileKey. */
        profileKey: Uint8Array;

        /** MessageRequestResponse profile. */
        profile?: (SessionProtos.LokiProfile.$Properties|null);

        /**
         * Creates a new MessageRequestResponse instance using the specified properties.
         * @param [properties] Properties to set
         * @returns MessageRequestResponse instance
         */
        static create(properties: SessionProtos.MessageRequestResponse.$Shape): SessionProtos.MessageRequestResponse & SessionProtos.MessageRequestResponse.$Shape;
        static create(properties?: SessionProtos.MessageRequestResponse.$Properties): SessionProtos.MessageRequestResponse;

        /**
         * Encodes the specified MessageRequestResponse message. Does not implicitly {@link SessionProtos.MessageRequestResponse.verify|verify} messages.
         * @param message MessageRequestResponse message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.MessageRequestResponse.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a MessageRequestResponse message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.MessageRequestResponse & SessionProtos.MessageRequestResponse.$Shape} MessageRequestResponse
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.MessageRequestResponse & SessionProtos.MessageRequestResponse.$Shape;
    }

    namespace MessageRequestResponse {

        /** Properties of a MessageRequestResponse. */
        interface $Properties {

            /** MessageRequestResponse isApproved */
            isApproved: boolean;

            /** MessageRequestResponse profileKey */
            profileKey?: (Uint8Array|null);

            /** MessageRequestResponse profile */
            profile?: (SessionProtos.LokiProfile.$Properties|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a MessageRequestResponse. */
        type $Shape = SessionProtos.MessageRequestResponse.$Properties;
    }

    /**
     * Properties of a Content.
     * @deprecated Use SessionProtos.Content.$Properties instead.
     */
    interface IContent extends SessionProtos.Content.$Properties {
    }

    /** Represents a Content. */
    class Content {

        /**
         * Constructs a new Content.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.Content.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** Content dataMessage. */
        dataMessage?: (SessionProtos.DataMessage.$Properties|null);

        /** Content callMessage. */
        callMessage?: (SessionProtos.CallMessage.$Properties|null);

        /** Content receiptMessage. */
        receiptMessage?: (SessionProtos.ReceiptMessage.$Properties|null);

        /** Content typingMessage. */
        typingMessage?: (SessionProtos.TypingMessage.$Properties|null);

        /** Content dataExtractionNotification. */
        dataExtractionNotification?: (SessionProtos.DataExtractionNotification.$Properties|null);

        /** Content unsendRequest. */
        unsendRequest?: (SessionProtos.UnsendRequest.$Properties|null);

        /** Content messageRequestResponse. */
        messageRequestResponse?: (SessionProtos.MessageRequestResponse.$Properties|null);

        /** Content sharedConfigMessage. */
        sharedConfigMessage?: (SessionProtos.SharedConfigMessage.$Properties|null);

        /** Content expirationType. */
        expirationType: SessionProtos.Content.ExpirationType;

        /** Content expirationTimer. */
        expirationTimer: number;

        /** Content sigTimestamp. */
        sigTimestamp: number;

        /** Content proMessage. */
        proMessage?: (SessionProtos.ProMessage.$Properties|null);

        /** Content proSigForCommunityMessageOnly. */
        proSigForCommunityMessageOnly: Uint8Array;

        /**
         * Creates a new Content instance using the specified properties.
         * @param [properties] Properties to set
         * @returns Content instance
         */
        static create(properties: SessionProtos.Content.$Shape): SessionProtos.Content & SessionProtos.Content.$Shape;
        static create(properties?: SessionProtos.Content.$Properties): SessionProtos.Content;

        /**
         * Encodes the specified Content message. Does not implicitly {@link SessionProtos.Content.verify|verify} messages.
         * @param message Content message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.Content.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a Content message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.Content & SessionProtos.Content.$Shape} Content
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.Content & SessionProtos.Content.$Shape;
    }

    namespace Content {

        /** Properties of a Content. */
        interface $Properties {

            /** Content dataMessage */
            dataMessage?: (SessionProtos.DataMessage.$Properties|null);

            /** Content callMessage */
            callMessage?: (SessionProtos.CallMessage.$Properties|null);

            /** Content receiptMessage */
            receiptMessage?: (SessionProtos.ReceiptMessage.$Properties|null);

            /** Content typingMessage */
            typingMessage?: (SessionProtos.TypingMessage.$Properties|null);

            /** Content dataExtractionNotification */
            dataExtractionNotification?: (SessionProtos.DataExtractionNotification.$Properties|null);

            /** Content unsendRequest */
            unsendRequest?: (SessionProtos.UnsendRequest.$Properties|null);

            /** Content messageRequestResponse */
            messageRequestResponse?: (SessionProtos.MessageRequestResponse.$Properties|null);

            /** Content sharedConfigMessage */
            sharedConfigMessage?: (SessionProtos.SharedConfigMessage.$Properties|null);

            /** Content expirationType */
            expirationType?: (SessionProtos.Content.ExpirationType|null);

            /** Content expirationTimer */
            expirationTimer?: (number|null);

            /** Content sigTimestamp */
            sigTimestamp?: (number|null);

            /** Content proMessage */
            proMessage?: (SessionProtos.ProMessage.$Properties|null);

            /** Content proSigForCommunityMessageOnly */
            proSigForCommunityMessageOnly?: (Uint8Array|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a Content. */
        type $Shape = SessionProtos.Content.$Properties;

        /** ExpirationType enum. */
        enum ExpirationType {

            /** UNKNOWN value */
            UNKNOWN = 0,

            /** DELETE_AFTER_READ value */
            DELETE_AFTER_READ = 1,

            /** DELETE_AFTER_SEND value */
            DELETE_AFTER_SEND = 2
        }
    }

    /**
     * Properties of a CallMessage.
     * @deprecated Use SessionProtos.CallMessage.$Properties instead.
     */
    interface ICallMessage extends SessionProtos.CallMessage.$Properties {
    }

    /** Represents a CallMessage. */
    class CallMessage {

        /**
         * Constructs a new CallMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.CallMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** CallMessage type. */
        type: SessionProtos.CallMessage.Type;

        /** CallMessage sdps. */
        sdps: string[];

        /** CallMessage sdpMLineIndexes. */
        sdpMLineIndexes: number[];

        /** CallMessage sdpMids. */
        sdpMids: string[];

        /** CallMessage uuid. */
        uuid: string;

        /**
         * Creates a new CallMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns CallMessage instance
         */
        static create(properties: SessionProtos.CallMessage.$Shape): SessionProtos.CallMessage & SessionProtos.CallMessage.$Shape;
        static create(properties?: SessionProtos.CallMessage.$Properties): SessionProtos.CallMessage;

        /**
         * Encodes the specified CallMessage message. Does not implicitly {@link SessionProtos.CallMessage.verify|verify} messages.
         * @param message CallMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.CallMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a CallMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.CallMessage & SessionProtos.CallMessage.$Shape} CallMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.CallMessage & SessionProtos.CallMessage.$Shape;
    }

    namespace CallMessage {

        /** Properties of a CallMessage. */
        interface $Properties {

            /** CallMessage type */
            type: SessionProtos.CallMessage.Type;

            /** CallMessage sdps */
            sdps?: (string[]|null);

            /** CallMessage sdpMLineIndexes */
            sdpMLineIndexes?: (number[]|null);

            /** CallMessage sdpMids */
            sdpMids?: (string[]|null);

            /** CallMessage uuid */
            uuid: string;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a CallMessage. */
        type $Shape = SessionProtos.CallMessage.$Properties;

        /** Type enum. */
        enum Type {

            /** PRE_OFFER value */
            PRE_OFFER = 6,

            /** OFFER value */
            OFFER = 1,

            /** ANSWER value */
            ANSWER = 2,

            /** PROVISIONAL_ANSWER value */
            PROVISIONAL_ANSWER = 3,

            /** ICE_CANDIDATES value */
            ICE_CANDIDATES = 4,

            /** END_CALL value */
            END_CALL = 5
        }
    }

    /**
     * Properties of a KeyPair.
     * @deprecated Use SessionProtos.KeyPair.$Properties instead.
     */
    interface IKeyPair extends SessionProtos.KeyPair.$Properties {
    }

    /** Represents a KeyPair. */
    class KeyPair {

        /**
         * Constructs a new KeyPair.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.KeyPair.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** KeyPair publicKey. */
        publicKey: Uint8Array;

        /** KeyPair privateKey. */
        privateKey: Uint8Array;

        /**
         * Creates a new KeyPair instance using the specified properties.
         * @param [properties] Properties to set
         * @returns KeyPair instance
         */
        static create(properties: SessionProtos.KeyPair.$Shape): SessionProtos.KeyPair & SessionProtos.KeyPair.$Shape;
        static create(properties?: SessionProtos.KeyPair.$Properties): SessionProtos.KeyPair;

        /**
         * Encodes the specified KeyPair message. Does not implicitly {@link SessionProtos.KeyPair.verify|verify} messages.
         * @param message KeyPair message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.KeyPair.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a KeyPair message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.KeyPair & SessionProtos.KeyPair.$Shape} KeyPair
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.KeyPair & SessionProtos.KeyPair.$Shape;
    }

    namespace KeyPair {

        /** Properties of a KeyPair. */
        interface $Properties {

            /** KeyPair publicKey */
            publicKey: Uint8Array;

            /** KeyPair privateKey */
            privateKey: Uint8Array;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a KeyPair. */
        type $Shape = SessionProtos.KeyPair.$Properties;
    }

    /**
     * Properties of a DataExtractionNotification.
     * @deprecated Use SessionProtos.DataExtractionNotification.$Properties instead.
     */
    interface IDataExtractionNotification extends SessionProtos.DataExtractionNotification.$Properties {
    }

    /** Represents a DataExtractionNotification. */
    class DataExtractionNotification {

        /**
         * Constructs a new DataExtractionNotification.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.DataExtractionNotification.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** DataExtractionNotification type. */
        type: SessionProtos.DataExtractionNotification.Type;

        /** DataExtractionNotification timestamp. */
        timestamp: number;

        /**
         * Creates a new DataExtractionNotification instance using the specified properties.
         * @param [properties] Properties to set
         * @returns DataExtractionNotification instance
         */
        static create(properties: SessionProtos.DataExtractionNotification.$Shape): SessionProtos.DataExtractionNotification & SessionProtos.DataExtractionNotification.$Shape;
        static create(properties?: SessionProtos.DataExtractionNotification.$Properties): SessionProtos.DataExtractionNotification;

        /**
         * Encodes the specified DataExtractionNotification message. Does not implicitly {@link SessionProtos.DataExtractionNotification.verify|verify} messages.
         * @param message DataExtractionNotification message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.DataExtractionNotification.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a DataExtractionNotification message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.DataExtractionNotification & SessionProtos.DataExtractionNotification.$Shape} DataExtractionNotification
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataExtractionNotification & SessionProtos.DataExtractionNotification.$Shape;
    }

    namespace DataExtractionNotification {

        /** Properties of a DataExtractionNotification. */
        interface $Properties {

            /** DataExtractionNotification type */
            type: SessionProtos.DataExtractionNotification.Type;

            /** DataExtractionNotification timestamp */
            timestamp?: (number|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a DataExtractionNotification. */
        type $Shape = SessionProtos.DataExtractionNotification.$Properties;

        /** Type enum. */
        enum Type {

            /** SCREENSHOT value */
            SCREENSHOT = 1,

            /** MEDIA_SAVED value */
            MEDIA_SAVED = 2
        }
    }

    /**
     * Properties of a LokiProfile.
     * @deprecated Use SessionProtos.LokiProfile.$Properties instead.
     */
    interface ILokiProfile extends SessionProtos.LokiProfile.$Properties {
    }

    /** Represents a LokiProfile. */
    class LokiProfile {

        /**
         * Constructs a new LokiProfile.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.LokiProfile.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** LokiProfile displayName. */
        displayName: string;

        /** LokiProfile profilePicture. */
        profilePicture: string;

        /** LokiProfile lastUpdateSeconds. */
        lastUpdateSeconds: number;

        /**
         * Creates a new LokiProfile instance using the specified properties.
         * @param [properties] Properties to set
         * @returns LokiProfile instance
         */
        static create(properties: SessionProtos.LokiProfile.$Shape): SessionProtos.LokiProfile & SessionProtos.LokiProfile.$Shape;
        static create(properties?: SessionProtos.LokiProfile.$Properties): SessionProtos.LokiProfile;

        /**
         * Encodes the specified LokiProfile message. Does not implicitly {@link SessionProtos.LokiProfile.verify|verify} messages.
         * @param message LokiProfile message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.LokiProfile.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a LokiProfile message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.LokiProfile & SessionProtos.LokiProfile.$Shape} LokiProfile
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.LokiProfile & SessionProtos.LokiProfile.$Shape;
    }

    namespace LokiProfile {

        /** Properties of a LokiProfile. */
        interface $Properties {

            /** LokiProfile displayName */
            displayName?: (string|null);

            /** LokiProfile profilePicture */
            profilePicture?: (string|null);

            /** LokiProfile lastUpdateSeconds */
            lastUpdateSeconds?: (number|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a LokiProfile. */
        type $Shape = SessionProtos.LokiProfile.$Properties;
    }

    /**
     * Properties of a DataMessage.
     * @deprecated Use SessionProtos.DataMessage.$Properties instead.
     */
    interface IDataMessage extends SessionProtos.DataMessage.$Properties {
    }

    /** Represents a DataMessage. */
    class DataMessage {

        /**
         * Constructs a new DataMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.DataMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** DataMessage body. */
        body: string;

        /** DataMessage attachments. */
        attachments: SessionProtos.AttachmentPointer.$Properties[];

        /** DataMessage flags. */
        flags: number;

        /** DataMessage profileKey. */
        profileKey: Uint8Array;

        /** DataMessage timestamp. */
        timestamp: number;

        /** DataMessage quote. */
        quote?: (SessionProtos.DataMessage.Quote.$Properties|null);

        /** DataMessage preview. */
        preview: SessionProtos.DataMessage.Preview.$Properties[];

        /** DataMessage reaction. */
        reaction?: (SessionProtos.DataMessage.Reaction.$Properties|null);

        /** DataMessage profile. */
        profile?: (SessionProtos.LokiProfile.$Properties|null);

        /** DataMessage openGroupInvitation. */
        openGroupInvitation?: (SessionProtos.DataMessage.OpenGroupInvitation.$Properties|null);

        /** DataMessage syncTarget. */
        syncTarget: string;

        /** DataMessage blocksCommunityMessageRequests. */
        blocksCommunityMessageRequests: boolean;

        /** DataMessage groupUpdateMessage. */
        groupUpdateMessage?: (SessionProtos.GroupUpdateMessage.$Properties|null);

        /**
         * Creates a new DataMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns DataMessage instance
         */
        static create(properties: SessionProtos.DataMessage.$Shape): SessionProtos.DataMessage & SessionProtos.DataMessage.$Shape;
        static create(properties?: SessionProtos.DataMessage.$Properties): SessionProtos.DataMessage;

        /**
         * Encodes the specified DataMessage message. Does not implicitly {@link SessionProtos.DataMessage.verify|verify} messages.
         * @param message DataMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.DataMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a DataMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.DataMessage & SessionProtos.DataMessage.$Shape} DataMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataMessage & SessionProtos.DataMessage.$Shape;
    }

    namespace DataMessage {

        /** Properties of a DataMessage. */
        interface $Properties {

            /** DataMessage body */
            body?: (string|null);

            /** DataMessage attachments */
            attachments?: (SessionProtos.AttachmentPointer.$Properties[]|null);

            /** DataMessage flags */
            flags?: (number|null);

            /** DataMessage profileKey */
            profileKey?: (Uint8Array|null);

            /** DataMessage timestamp */
            timestamp?: (number|null);

            /** DataMessage quote */
            quote?: (SessionProtos.DataMessage.Quote.$Properties|null);

            /** DataMessage preview */
            preview?: (SessionProtos.DataMessage.Preview.$Properties[]|null);

            /** DataMessage reaction */
            reaction?: (SessionProtos.DataMessage.Reaction.$Properties|null);

            /** DataMessage profile */
            profile?: (SessionProtos.LokiProfile.$Properties|null);

            /** DataMessage openGroupInvitation */
            openGroupInvitation?: (SessionProtos.DataMessage.OpenGroupInvitation.$Properties|null);

            /** DataMessage syncTarget */
            syncTarget?: (string|null);

            /** DataMessage blocksCommunityMessageRequests */
            blocksCommunityMessageRequests?: (boolean|null);

            /** DataMessage groupUpdateMessage */
            groupUpdateMessage?: (SessionProtos.GroupUpdateMessage.$Properties|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a DataMessage. */
        type $Shape = SessionProtos.DataMessage.$Properties;

        /** Flags enum. */
        enum Flags {

            /** EXPIRATION_TIMER_UPDATE value */
            EXPIRATION_TIMER_UPDATE = 2
        }

        /**
         * Properties of a Quote.
         * @deprecated Use SessionProtos.DataMessage.Quote.$Properties instead.
         */
        interface IQuote extends SessionProtos.DataMessage.Quote.$Properties {
        }

        /** Represents a Quote. */
        class Quote {

            /**
             * Constructs a new Quote.
             * @param [properties] Properties to set
             */
            constructor(properties?: SessionProtos.DataMessage.Quote.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** Quote id. */
            id: number;

            /** Quote author. */
            author: string;

            /** Quote text. */
            text: string;

            /** Quote attachments. */
            attachments: SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties[];

            /**
             * Creates a new Quote instance using the specified properties.
             * @param [properties] Properties to set
             * @returns Quote instance
             */
            static create(properties: SessionProtos.DataMessage.Quote.$Shape): SessionProtos.DataMessage.Quote & SessionProtos.DataMessage.Quote.$Shape;
            static create(properties?: SessionProtos.DataMessage.Quote.$Properties): SessionProtos.DataMessage.Quote;

            /**
             * Encodes the specified Quote message. Does not implicitly {@link SessionProtos.DataMessage.Quote.verify|verify} messages.
             * @param message Quote message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: SessionProtos.DataMessage.Quote.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes a Quote message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.Quote & SessionProtos.DataMessage.Quote.$Shape} Quote
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataMessage.Quote & SessionProtos.DataMessage.Quote.$Shape;
        }

        namespace Quote {

            /** Properties of a Quote. */
            interface $Properties {

                /** Quote id */
                id: number;

                /** Quote author */
                author: string;

                /** Quote text */
                text?: (string|null);

                /** Quote attachments */
                attachments?: (SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties[]|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of a Quote. */
            type $Shape = SessionProtos.DataMessage.Quote.$Properties;

            /**
             * Properties of a QuotedAttachment.
             * @deprecated Use SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties instead.
             */
            interface IQuotedAttachment extends SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties {
            }

            /** Represents a QuotedAttachment. */
            class QuotedAttachment {

                /**
                 * Constructs a new QuotedAttachment.
                 * @param [properties] Properties to set
                 */
                constructor(properties?: SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];

                /** QuotedAttachment contentType. */
                contentType: string;

                /** QuotedAttachment fileName. */
                fileName: string;

                /** QuotedAttachment thumbnail. */
                thumbnail?: (SessionProtos.AttachmentPointer.$Properties|null);

                /** QuotedAttachment flags. */
                flags: number;

                /**
                 * Creates a new QuotedAttachment instance using the specified properties.
                 * @param [properties] Properties to set
                 * @returns QuotedAttachment instance
                 */
                static create(properties: SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape): SessionProtos.DataMessage.Quote.QuotedAttachment & SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape;
                static create(properties?: SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties): SessionProtos.DataMessage.Quote.QuotedAttachment;

                /**
                 * Encodes the specified QuotedAttachment message. Does not implicitly {@link SessionProtos.DataMessage.Quote.QuotedAttachment.verify|verify} messages.
                 * @param message QuotedAttachment message or plain object to encode
                 * @param [writer] Writer to encode to
                 * @returns Writer
                 */
                static encode(message: SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

                /**
                 * Decodes a QuotedAttachment message from the specified reader or buffer.
                 * @param reader Reader or buffer to decode from
                 * @param [length] Message length if known beforehand
                 * @returns {SessionProtos.DataMessage.Quote.QuotedAttachment & SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape} QuotedAttachment
                 * @throws {Error} If the payload is not a reader or valid buffer
                 * @throws {$protobuf.util.ProtocolError} If required fields are missing
                 */
                static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataMessage.Quote.QuotedAttachment & SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape;
            }

            namespace QuotedAttachment {

                /** Properties of a QuotedAttachment. */
                interface $Properties {

                    /** QuotedAttachment contentType */
                    contentType?: (string|null);

                    /** QuotedAttachment fileName */
                    fileName?: (string|null);

                    /** QuotedAttachment thumbnail */
                    thumbnail?: (SessionProtos.AttachmentPointer.$Properties|null);

                    /** QuotedAttachment flags */
                    flags?: (number|null);

                    /** Unknown fields preserved while decoding when enabled */
                    $unknowns?: Uint8Array[];
                }

                /** Shape of a QuotedAttachment. */
                type $Shape = SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties;

                /** Flags enum. */
                enum Flags {

                    /** VOICE_MESSAGE value */
                    VOICE_MESSAGE = 1
                }
            }
        }

        /**
         * Properties of a Preview.
         * @deprecated Use SessionProtos.DataMessage.Preview.$Properties instead.
         */
        interface IPreview extends SessionProtos.DataMessage.Preview.$Properties {
        }

        /** Represents a Preview. */
        class Preview {

            /**
             * Constructs a new Preview.
             * @param [properties] Properties to set
             */
            constructor(properties?: SessionProtos.DataMessage.Preview.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** Preview url. */
            url: string;

            /** Preview title. */
            title: string;

            /** Preview image. */
            image?: (SessionProtos.AttachmentPointer.$Properties|null);

            /**
             * Creates a new Preview instance using the specified properties.
             * @param [properties] Properties to set
             * @returns Preview instance
             */
            static create(properties: SessionProtos.DataMessage.Preview.$Shape): SessionProtos.DataMessage.Preview & SessionProtos.DataMessage.Preview.$Shape;
            static create(properties?: SessionProtos.DataMessage.Preview.$Properties): SessionProtos.DataMessage.Preview;

            /**
             * Encodes the specified Preview message. Does not implicitly {@link SessionProtos.DataMessage.Preview.verify|verify} messages.
             * @param message Preview message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: SessionProtos.DataMessage.Preview.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes a Preview message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.Preview & SessionProtos.DataMessage.Preview.$Shape} Preview
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataMessage.Preview & SessionProtos.DataMessage.Preview.$Shape;
        }

        namespace Preview {

            /** Properties of a Preview. */
            interface $Properties {

                /** Preview url */
                url: string;

                /** Preview title */
                title?: (string|null);

                /** Preview image */
                image?: (SessionProtos.AttachmentPointer.$Properties|null);

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of a Preview. */
            type $Shape = SessionProtos.DataMessage.Preview.$Properties;
        }

        /**
         * Properties of a Reaction.
         * @deprecated Use SessionProtos.DataMessage.Reaction.$Properties instead.
         */
        interface IReaction extends SessionProtos.DataMessage.Reaction.$Properties {
        }

        /** Represents a Reaction. */
        class Reaction {

            /**
             * Constructs a new Reaction.
             * @param [properties] Properties to set
             */
            constructor(properties?: SessionProtos.DataMessage.Reaction.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** Reaction id. */
            id: number;

            /** Reaction author. */
            author: string;

            /** Reaction emoji. */
            emoji: string;

            /** Reaction action. */
            action: SessionProtos.DataMessage.Reaction.Action;

            /**
             * Creates a new Reaction instance using the specified properties.
             * @param [properties] Properties to set
             * @returns Reaction instance
             */
            static create(properties: SessionProtos.DataMessage.Reaction.$Shape): SessionProtos.DataMessage.Reaction & SessionProtos.DataMessage.Reaction.$Shape;
            static create(properties?: SessionProtos.DataMessage.Reaction.$Properties): SessionProtos.DataMessage.Reaction;

            /**
             * Encodes the specified Reaction message. Does not implicitly {@link SessionProtos.DataMessage.Reaction.verify|verify} messages.
             * @param message Reaction message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: SessionProtos.DataMessage.Reaction.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes a Reaction message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.Reaction & SessionProtos.DataMessage.Reaction.$Shape} Reaction
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataMessage.Reaction & SessionProtos.DataMessage.Reaction.$Shape;
        }

        namespace Reaction {

            /** Properties of a Reaction. */
            interface $Properties {

                /** Reaction id */
                id: number;

                /** Reaction author */
                author: string;

                /** Reaction emoji */
                emoji?: (string|null);

                /** Reaction action */
                action: SessionProtos.DataMessage.Reaction.Action;

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of a Reaction. */
            type $Shape = SessionProtos.DataMessage.Reaction.$Properties;

            /** Action enum. */
            enum Action {

                /** REACT value */
                REACT = 0,

                /** REMOVE value */
                REMOVE = 1
            }
        }

        /**
         * Properties of an OpenGroupInvitation.
         * @deprecated Use SessionProtos.DataMessage.OpenGroupInvitation.$Properties instead.
         */
        interface IOpenGroupInvitation extends SessionProtos.DataMessage.OpenGroupInvitation.$Properties {
        }

        /** Represents an OpenGroupInvitation. */
        class OpenGroupInvitation {

            /**
             * Constructs a new OpenGroupInvitation.
             * @param [properties] Properties to set
             */
            constructor(properties?: SessionProtos.DataMessage.OpenGroupInvitation.$Properties);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];

            /** OpenGroupInvitation url. */
            url: string;

            /** OpenGroupInvitation name. */
            name: string;

            /**
             * Creates a new OpenGroupInvitation instance using the specified properties.
             * @param [properties] Properties to set
             * @returns OpenGroupInvitation instance
             */
            static create(properties: SessionProtos.DataMessage.OpenGroupInvitation.$Shape): SessionProtos.DataMessage.OpenGroupInvitation & SessionProtos.DataMessage.OpenGroupInvitation.$Shape;
            static create(properties?: SessionProtos.DataMessage.OpenGroupInvitation.$Properties): SessionProtos.DataMessage.OpenGroupInvitation;

            /**
             * Encodes the specified OpenGroupInvitation message. Does not implicitly {@link SessionProtos.DataMessage.OpenGroupInvitation.verify|verify} messages.
             * @param message OpenGroupInvitation message or plain object to encode
             * @param [writer] Writer to encode to
             * @returns Writer
             */
            static encode(message: SessionProtos.DataMessage.OpenGroupInvitation.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

            /**
             * Decodes an OpenGroupInvitation message from the specified reader or buffer.
             * @param reader Reader or buffer to decode from
             * @param [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.OpenGroupInvitation & SessionProtos.DataMessage.OpenGroupInvitation.$Shape} OpenGroupInvitation
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.DataMessage.OpenGroupInvitation & SessionProtos.DataMessage.OpenGroupInvitation.$Shape;
        }

        namespace OpenGroupInvitation {

            /** Properties of an OpenGroupInvitation. */
            interface $Properties {

                /** OpenGroupInvitation url */
                url: string;

                /** OpenGroupInvitation name */
                name: string;

                /** Unknown fields preserved while decoding when enabled */
                $unknowns?: Uint8Array[];
            }

            /** Shape of an OpenGroupInvitation. */
            type $Shape = SessionProtos.DataMessage.OpenGroupInvitation.$Properties;
        }
    }

    /**
     * Properties of a ReceiptMessage.
     * @deprecated Use SessionProtos.ReceiptMessage.$Properties instead.
     */
    interface IReceiptMessage extends SessionProtos.ReceiptMessage.$Properties {
    }

    /** Represents a ReceiptMessage. */
    class ReceiptMessage {

        /**
         * Constructs a new ReceiptMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.ReceiptMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** ReceiptMessage type. */
        type: SessionProtos.ReceiptMessage.Type;

        /** ReceiptMessage timestamp. */
        timestamp: number[];

        /**
         * Creates a new ReceiptMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns ReceiptMessage instance
         */
        static create(properties: SessionProtos.ReceiptMessage.$Shape): SessionProtos.ReceiptMessage & SessionProtos.ReceiptMessage.$Shape;
        static create(properties?: SessionProtos.ReceiptMessage.$Properties): SessionProtos.ReceiptMessage;

        /**
         * Encodes the specified ReceiptMessage message. Does not implicitly {@link SessionProtos.ReceiptMessage.verify|verify} messages.
         * @param message ReceiptMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.ReceiptMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a ReceiptMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.ReceiptMessage & SessionProtos.ReceiptMessage.$Shape} ReceiptMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.ReceiptMessage & SessionProtos.ReceiptMessage.$Shape;
    }

    namespace ReceiptMessage {

        /** Properties of a ReceiptMessage. */
        interface $Properties {

            /** ReceiptMessage type */
            type: SessionProtos.ReceiptMessage.Type;

            /** ReceiptMessage timestamp */
            timestamp?: (number[]|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a ReceiptMessage. */
        type $Shape = SessionProtos.ReceiptMessage.$Properties;

        /** Type enum. */
        enum Type {

            /** DELIVERY value */
            DELIVERY = 0,

            /** READ value */
            READ = 1
        }
    }

    /**
     * Properties of an AttachmentPointer.
     * @deprecated Use SessionProtos.AttachmentPointer.$Properties instead.
     */
    interface IAttachmentPointer extends SessionProtos.AttachmentPointer.$Properties {
    }

    /** Represents an AttachmentPointer. */
    class AttachmentPointer {

        /**
         * Constructs a new AttachmentPointer.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.AttachmentPointer.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** AttachmentPointer id. */
        id: number;

        /** AttachmentPointer contentType. */
        contentType: string;

        /** AttachmentPointer key. */
        key: Uint8Array;

        /** AttachmentPointer size. */
        size: number;

        /** AttachmentPointer thumbnail. */
        thumbnail: Uint8Array;

        /** AttachmentPointer digest. */
        digest: Uint8Array;

        /** AttachmentPointer fileName. */
        fileName: string;

        /** AttachmentPointer flags. */
        flags: number;

        /** AttachmentPointer width. */
        width: number;

        /** AttachmentPointer height. */
        height: number;

        /** AttachmentPointer caption. */
        caption: string;

        /** AttachmentPointer url. */
        url: string;

        /**
         * Creates a new AttachmentPointer instance using the specified properties.
         * @param [properties] Properties to set
         * @returns AttachmentPointer instance
         */
        static create(properties: SessionProtos.AttachmentPointer.$Shape): SessionProtos.AttachmentPointer & SessionProtos.AttachmentPointer.$Shape;
        static create(properties?: SessionProtos.AttachmentPointer.$Properties): SessionProtos.AttachmentPointer;

        /**
         * Encodes the specified AttachmentPointer message. Does not implicitly {@link SessionProtos.AttachmentPointer.verify|verify} messages.
         * @param message AttachmentPointer message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.AttachmentPointer.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes an AttachmentPointer message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.AttachmentPointer & SessionProtos.AttachmentPointer.$Shape} AttachmentPointer
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.AttachmentPointer & SessionProtos.AttachmentPointer.$Shape;
    }

    namespace AttachmentPointer {

        /** Properties of an AttachmentPointer. */
        interface $Properties {

            /** AttachmentPointer id */
            id: number;

            /** AttachmentPointer contentType */
            contentType?: (string|null);

            /** AttachmentPointer key */
            key?: (Uint8Array|null);

            /** AttachmentPointer size */
            size?: (number|null);

            /** AttachmentPointer thumbnail */
            thumbnail?: (Uint8Array|null);

            /** AttachmentPointer digest */
            digest?: (Uint8Array|null);

            /** AttachmentPointer fileName */
            fileName?: (string|null);

            /** AttachmentPointer flags */
            flags?: (number|null);

            /** AttachmentPointer width */
            width?: (number|null);

            /** AttachmentPointer height */
            height?: (number|null);

            /** AttachmentPointer caption */
            caption?: (string|null);

            /** AttachmentPointer url */
            url?: (string|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of an AttachmentPointer. */
        type $Shape = SessionProtos.AttachmentPointer.$Properties;

        /** Flags enum. */
        enum Flags {

            /** VOICE_MESSAGE value */
            VOICE_MESSAGE = 1
        }
    }

    /**
     * Properties of a SharedConfigMessage.
     * @deprecated Use SessionProtos.SharedConfigMessage.$Properties instead.
     */
    interface ISharedConfigMessage extends SessionProtos.SharedConfigMessage.$Properties {
    }

    /** Represents a SharedConfigMessage. */
    class SharedConfigMessage {

        /**
         * Constructs a new SharedConfigMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.SharedConfigMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** SharedConfigMessage kind. */
        kind: SessionProtos.SharedConfigMessage.Kind;

        /** SharedConfigMessage seqno. */
        seqno: number;

        /** SharedConfigMessage data. */
        data: Uint8Array;

        /**
         * Creates a new SharedConfigMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns SharedConfigMessage instance
         */
        static create(properties: SessionProtos.SharedConfigMessage.$Shape): SessionProtos.SharedConfigMessage & SessionProtos.SharedConfigMessage.$Shape;
        static create(properties?: SessionProtos.SharedConfigMessage.$Properties): SessionProtos.SharedConfigMessage;

        /**
         * Encodes the specified SharedConfigMessage message. Does not implicitly {@link SessionProtos.SharedConfigMessage.verify|verify} messages.
         * @param message SharedConfigMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.SharedConfigMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a SharedConfigMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.SharedConfigMessage & SessionProtos.SharedConfigMessage.$Shape} SharedConfigMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.SharedConfigMessage & SessionProtos.SharedConfigMessage.$Shape;
    }

    namespace SharedConfigMessage {

        /** Properties of a SharedConfigMessage. */
        interface $Properties {

            /** SharedConfigMessage kind */
            kind: SessionProtos.SharedConfigMessage.Kind;

            /** SharedConfigMessage seqno */
            seqno: number;

            /** SharedConfigMessage data */
            data: Uint8Array;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a SharedConfigMessage. */
        type $Shape = SessionProtos.SharedConfigMessage.$Properties;

        /** Kind enum. */
        enum Kind {

            /** USER_PROFILE value */
            USER_PROFILE = 1,

            /** CONTACTS value */
            CONTACTS = 2,

            /** CONVO_INFO_VOLATILE value */
            CONVO_INFO_VOLATILE = 3,

            /** USER_GROUPS value */
            USER_GROUPS = 4
        }
    }

    /**
     * Properties of a GroupUpdateMessage.
     * @deprecated Use SessionProtos.GroupUpdateMessage.$Properties instead.
     */
    interface IGroupUpdateMessage extends SessionProtos.GroupUpdateMessage.$Properties {
    }

    /** Represents a GroupUpdateMessage. */
    class GroupUpdateMessage {

        /**
         * Constructs a new GroupUpdateMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdateMessage inviteMessage. */
        inviteMessage?: (SessionProtos.GroupUpdateInviteMessage.$Properties|null);

        /** GroupUpdateMessage infoChangeMessage. */
        infoChangeMessage?: (SessionProtos.GroupUpdateInfoChangeMessage.$Properties|null);

        /** GroupUpdateMessage memberChangeMessage. */
        memberChangeMessage?: (SessionProtos.GroupUpdateMemberChangeMessage.$Properties|null);

        /** GroupUpdateMessage promoteMessage. */
        promoteMessage?: (SessionProtos.GroupUpdatePromoteMessage.$Properties|null);

        /** GroupUpdateMessage memberLeftMessage. */
        memberLeftMessage?: (SessionProtos.GroupUpdateMemberLeftMessage.$Properties|null);

        /** GroupUpdateMessage inviteResponse. */
        inviteResponse?: (SessionProtos.GroupUpdateInviteResponseMessage.$Properties|null);

        /** GroupUpdateMessage deleteMemberContent. */
        deleteMemberContent?: (SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties|null);

        /** GroupUpdateMessage memberLeftNotificationMessage. */
        memberLeftNotificationMessage?: (SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties|null);

        /**
         * Creates a new GroupUpdateMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateMessage.$Shape): SessionProtos.GroupUpdateMessage & SessionProtos.GroupUpdateMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateMessage.$Properties): SessionProtos.GroupUpdateMessage;

        /**
         * Encodes the specified GroupUpdateMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMessage.verify|verify} messages.
         * @param message GroupUpdateMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMessage & SessionProtos.GroupUpdateMessage.$Shape} GroupUpdateMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateMessage & SessionProtos.GroupUpdateMessage.$Shape;
    }

    namespace GroupUpdateMessage {

        /** Properties of a GroupUpdateMessage. */
        interface $Properties {

            /** GroupUpdateMessage inviteMessage */
            inviteMessage?: (SessionProtos.GroupUpdateInviteMessage.$Properties|null);

            /** GroupUpdateMessage infoChangeMessage */
            infoChangeMessage?: (SessionProtos.GroupUpdateInfoChangeMessage.$Properties|null);

            /** GroupUpdateMessage memberChangeMessage */
            memberChangeMessage?: (SessionProtos.GroupUpdateMemberChangeMessage.$Properties|null);

            /** GroupUpdateMessage promoteMessage */
            promoteMessage?: (SessionProtos.GroupUpdatePromoteMessage.$Properties|null);

            /** GroupUpdateMessage memberLeftMessage */
            memberLeftMessage?: (SessionProtos.GroupUpdateMemberLeftMessage.$Properties|null);

            /** GroupUpdateMessage inviteResponse */
            inviteResponse?: (SessionProtos.GroupUpdateInviteResponseMessage.$Properties|null);

            /** GroupUpdateMessage deleteMemberContent */
            deleteMemberContent?: (SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties|null);

            /** GroupUpdateMessage memberLeftNotificationMessage */
            memberLeftNotificationMessage?: (SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateMessage. */
        type $Shape = SessionProtos.GroupUpdateMessage.$Properties;
    }

    /**
     * Properties of a GroupUpdateInviteMessage.
     * @deprecated Use SessionProtos.GroupUpdateInviteMessage.$Properties instead.
     */
    interface IGroupUpdateInviteMessage extends SessionProtos.GroupUpdateInviteMessage.$Properties {
    }

    /** Represents a GroupUpdateInviteMessage. */
    class GroupUpdateInviteMessage {

        /**
         * Constructs a new GroupUpdateInviteMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateInviteMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdateInviteMessage groupSessionId. */
        groupSessionId: string;

        /** GroupUpdateInviteMessage name. */
        name: string;

        /** GroupUpdateInviteMessage memberAuthData. */
        memberAuthData: Uint8Array;

        /** GroupUpdateInviteMessage adminSignature. */
        adminSignature: Uint8Array;

        /**
         * Creates a new GroupUpdateInviteMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateInviteMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateInviteMessage.$Shape): SessionProtos.GroupUpdateInviteMessage & SessionProtos.GroupUpdateInviteMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateInviteMessage.$Properties): SessionProtos.GroupUpdateInviteMessage;

        /**
         * Encodes the specified GroupUpdateInviteMessage message. Does not implicitly {@link SessionProtos.GroupUpdateInviteMessage.verify|verify} messages.
         * @param message GroupUpdateInviteMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateInviteMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateInviteMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateInviteMessage & SessionProtos.GroupUpdateInviteMessage.$Shape} GroupUpdateInviteMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateInviteMessage & SessionProtos.GroupUpdateInviteMessage.$Shape;
    }

    namespace GroupUpdateInviteMessage {

        /** Properties of a GroupUpdateInviteMessage. */
        interface $Properties {

            /** GroupUpdateInviteMessage groupSessionId */
            groupSessionId: string;

            /** GroupUpdateInviteMessage name */
            name: string;

            /** GroupUpdateInviteMessage memberAuthData */
            memberAuthData: Uint8Array;

            /** GroupUpdateInviteMessage adminSignature */
            adminSignature: Uint8Array;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateInviteMessage. */
        type $Shape = SessionProtos.GroupUpdateInviteMessage.$Properties;
    }

    /**
     * Properties of a GroupUpdatePromoteMessage.
     * @deprecated Use SessionProtos.GroupUpdatePromoteMessage.$Properties instead.
     */
    interface IGroupUpdatePromoteMessage extends SessionProtos.GroupUpdatePromoteMessage.$Properties {
    }

    /** Represents a GroupUpdatePromoteMessage. */
    class GroupUpdatePromoteMessage {

        /**
         * Constructs a new GroupUpdatePromoteMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdatePromoteMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdatePromoteMessage groupIdentitySeed. */
        groupIdentitySeed: Uint8Array;

        /** GroupUpdatePromoteMessage name. */
        name: string;

        /**
         * Creates a new GroupUpdatePromoteMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdatePromoteMessage instance
         */
        static create(properties: SessionProtos.GroupUpdatePromoteMessage.$Shape): SessionProtos.GroupUpdatePromoteMessage & SessionProtos.GroupUpdatePromoteMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdatePromoteMessage.$Properties): SessionProtos.GroupUpdatePromoteMessage;

        /**
         * Encodes the specified GroupUpdatePromoteMessage message. Does not implicitly {@link SessionProtos.GroupUpdatePromoteMessage.verify|verify} messages.
         * @param message GroupUpdatePromoteMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdatePromoteMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdatePromoteMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdatePromoteMessage & SessionProtos.GroupUpdatePromoteMessage.$Shape} GroupUpdatePromoteMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdatePromoteMessage & SessionProtos.GroupUpdatePromoteMessage.$Shape;
    }

    namespace GroupUpdatePromoteMessage {

        /** Properties of a GroupUpdatePromoteMessage. */
        interface $Properties {

            /** GroupUpdatePromoteMessage groupIdentitySeed */
            groupIdentitySeed: Uint8Array;

            /** GroupUpdatePromoteMessage name */
            name: string;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdatePromoteMessage. */
        type $Shape = SessionProtos.GroupUpdatePromoteMessage.$Properties;
    }

    /**
     * Properties of a GroupUpdateInfoChangeMessage.
     * @deprecated Use SessionProtos.GroupUpdateInfoChangeMessage.$Properties instead.
     */
    interface IGroupUpdateInfoChangeMessage extends SessionProtos.GroupUpdateInfoChangeMessage.$Properties {
    }

    /** Represents a GroupUpdateInfoChangeMessage. */
    class GroupUpdateInfoChangeMessage {

        /**
         * Constructs a new GroupUpdateInfoChangeMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateInfoChangeMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdateInfoChangeMessage type. */
        type: SessionProtos.GroupUpdateInfoChangeMessage.Type;

        /** GroupUpdateInfoChangeMessage updatedName. */
        updatedName: string;

        /** GroupUpdateInfoChangeMessage updatedExpiration. */
        updatedExpiration: number;

        /** GroupUpdateInfoChangeMessage adminSignature. */
        adminSignature: Uint8Array;

        /**
         * Creates a new GroupUpdateInfoChangeMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateInfoChangeMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateInfoChangeMessage.$Shape): SessionProtos.GroupUpdateInfoChangeMessage & SessionProtos.GroupUpdateInfoChangeMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateInfoChangeMessage.$Properties): SessionProtos.GroupUpdateInfoChangeMessage;

        /**
         * Encodes the specified GroupUpdateInfoChangeMessage message. Does not implicitly {@link SessionProtos.GroupUpdateInfoChangeMessage.verify|verify} messages.
         * @param message GroupUpdateInfoChangeMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateInfoChangeMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateInfoChangeMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateInfoChangeMessage & SessionProtos.GroupUpdateInfoChangeMessage.$Shape} GroupUpdateInfoChangeMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateInfoChangeMessage & SessionProtos.GroupUpdateInfoChangeMessage.$Shape;
    }

    namespace GroupUpdateInfoChangeMessage {

        /** Properties of a GroupUpdateInfoChangeMessage. */
        interface $Properties {

            /** GroupUpdateInfoChangeMessage type */
            type: SessionProtos.GroupUpdateInfoChangeMessage.Type;

            /** GroupUpdateInfoChangeMessage updatedName */
            updatedName?: (string|null);

            /** GroupUpdateInfoChangeMessage updatedExpiration */
            updatedExpiration?: (number|null);

            /** GroupUpdateInfoChangeMessage adminSignature */
            adminSignature: Uint8Array;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateInfoChangeMessage. */
        type $Shape = SessionProtos.GroupUpdateInfoChangeMessage.$Properties;

        /** Type enum. */
        enum Type {

            /** NAME value */
            NAME = 1,

            /** AVATAR value */
            AVATAR = 2,

            /** DISAPPEARING_MESSAGES value */
            DISAPPEARING_MESSAGES = 3
        }
    }

    /**
     * Properties of a GroupUpdateMemberChangeMessage.
     * @deprecated Use SessionProtos.GroupUpdateMemberChangeMessage.$Properties instead.
     */
    interface IGroupUpdateMemberChangeMessage extends SessionProtos.GroupUpdateMemberChangeMessage.$Properties {
    }

    /** Represents a GroupUpdateMemberChangeMessage. */
    class GroupUpdateMemberChangeMessage {

        /**
         * Constructs a new GroupUpdateMemberChangeMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateMemberChangeMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdateMemberChangeMessage type. */
        type: SessionProtos.GroupUpdateMemberChangeMessage.Type;

        /** GroupUpdateMemberChangeMessage memberSessionIds. */
        memberSessionIds: string[];

        /** GroupUpdateMemberChangeMessage historyShared. */
        historyShared: boolean;

        /** GroupUpdateMemberChangeMessage adminSignature. */
        adminSignature: Uint8Array;

        /**
         * Creates a new GroupUpdateMemberChangeMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateMemberChangeMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateMemberChangeMessage.$Shape): SessionProtos.GroupUpdateMemberChangeMessage & SessionProtos.GroupUpdateMemberChangeMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateMemberChangeMessage.$Properties): SessionProtos.GroupUpdateMemberChangeMessage;

        /**
         * Encodes the specified GroupUpdateMemberChangeMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMemberChangeMessage.verify|verify} messages.
         * @param message GroupUpdateMemberChangeMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateMemberChangeMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateMemberChangeMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMemberChangeMessage & SessionProtos.GroupUpdateMemberChangeMessage.$Shape} GroupUpdateMemberChangeMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateMemberChangeMessage & SessionProtos.GroupUpdateMemberChangeMessage.$Shape;
    }

    namespace GroupUpdateMemberChangeMessage {

        /** Properties of a GroupUpdateMemberChangeMessage. */
        interface $Properties {

            /** GroupUpdateMemberChangeMessage type */
            type: SessionProtos.GroupUpdateMemberChangeMessage.Type;

            /** GroupUpdateMemberChangeMessage memberSessionIds */
            memberSessionIds?: (string[]|null);

            /** GroupUpdateMemberChangeMessage historyShared */
            historyShared?: (boolean|null);

            /** GroupUpdateMemberChangeMessage adminSignature */
            adminSignature: Uint8Array;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateMemberChangeMessage. */
        type $Shape = SessionProtos.GroupUpdateMemberChangeMessage.$Properties;

        /** Type enum. */
        enum Type {

            /** ADDED value */
            ADDED = 1,

            /** REMOVED value */
            REMOVED = 2,

            /** PROMOTED value */
            PROMOTED = 3
        }
    }

    /**
     * Properties of a GroupUpdateMemberLeftMessage.
     * @deprecated Use SessionProtos.GroupUpdateMemberLeftMessage.$Properties instead.
     */
    interface IGroupUpdateMemberLeftMessage extends SessionProtos.GroupUpdateMemberLeftMessage.$Properties {
    }

    /** Represents a GroupUpdateMemberLeftMessage. */
    class GroupUpdateMemberLeftMessage {

        /**
         * Constructs a new GroupUpdateMemberLeftMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateMemberLeftMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /**
         * Creates a new GroupUpdateMemberLeftMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateMemberLeftMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateMemberLeftMessage.$Shape): SessionProtos.GroupUpdateMemberLeftMessage & SessionProtos.GroupUpdateMemberLeftMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateMemberLeftMessage.$Properties): SessionProtos.GroupUpdateMemberLeftMessage;

        /**
         * Encodes the specified GroupUpdateMemberLeftMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMemberLeftMessage.verify|verify} messages.
         * @param message GroupUpdateMemberLeftMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateMemberLeftMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateMemberLeftMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMemberLeftMessage & SessionProtos.GroupUpdateMemberLeftMessage.$Shape} GroupUpdateMemberLeftMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateMemberLeftMessage & SessionProtos.GroupUpdateMemberLeftMessage.$Shape;
    }

    namespace GroupUpdateMemberLeftMessage {

        /** Properties of a GroupUpdateMemberLeftMessage. */
        interface $Properties {

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateMemberLeftMessage. */
        type $Shape = SessionProtos.GroupUpdateMemberLeftMessage.$Properties;
    }

    /**
     * Properties of a GroupUpdateMemberLeftNotificationMessage.
     * @deprecated Use SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties instead.
     */
    interface IGroupUpdateMemberLeftNotificationMessage extends SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties {
    }

    /** Represents a GroupUpdateMemberLeftNotificationMessage. */
    class GroupUpdateMemberLeftNotificationMessage {

        /**
         * Constructs a new GroupUpdateMemberLeftNotificationMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /**
         * Creates a new GroupUpdateMemberLeftNotificationMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateMemberLeftNotificationMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape): SessionProtos.GroupUpdateMemberLeftNotificationMessage & SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties): SessionProtos.GroupUpdateMemberLeftNotificationMessage;

        /**
         * Encodes the specified GroupUpdateMemberLeftNotificationMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMemberLeftNotificationMessage.verify|verify} messages.
         * @param message GroupUpdateMemberLeftNotificationMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateMemberLeftNotificationMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMemberLeftNotificationMessage & SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape} GroupUpdateMemberLeftNotificationMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateMemberLeftNotificationMessage & SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape;
    }

    namespace GroupUpdateMemberLeftNotificationMessage {

        /** Properties of a GroupUpdateMemberLeftNotificationMessage. */
        interface $Properties {

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateMemberLeftNotificationMessage. */
        type $Shape = SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties;
    }

    /**
     * Properties of a GroupUpdateInviteResponseMessage.
     * @deprecated Use SessionProtos.GroupUpdateInviteResponseMessage.$Properties instead.
     */
    interface IGroupUpdateInviteResponseMessage extends SessionProtos.GroupUpdateInviteResponseMessage.$Properties {
    }

    /** Represents a GroupUpdateInviteResponseMessage. */
    class GroupUpdateInviteResponseMessage {

        /**
         * Constructs a new GroupUpdateInviteResponseMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateInviteResponseMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdateInviteResponseMessage isApproved. */
        isApproved: boolean;

        /**
         * Creates a new GroupUpdateInviteResponseMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateInviteResponseMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateInviteResponseMessage.$Shape): SessionProtos.GroupUpdateInviteResponseMessage & SessionProtos.GroupUpdateInviteResponseMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateInviteResponseMessage.$Properties): SessionProtos.GroupUpdateInviteResponseMessage;

        /**
         * Encodes the specified GroupUpdateInviteResponseMessage message. Does not implicitly {@link SessionProtos.GroupUpdateInviteResponseMessage.verify|verify} messages.
         * @param message GroupUpdateInviteResponseMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateInviteResponseMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateInviteResponseMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateInviteResponseMessage & SessionProtos.GroupUpdateInviteResponseMessage.$Shape} GroupUpdateInviteResponseMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateInviteResponseMessage & SessionProtos.GroupUpdateInviteResponseMessage.$Shape;
    }

    namespace GroupUpdateInviteResponseMessage {

        /** Properties of a GroupUpdateInviteResponseMessage. */
        interface $Properties {

            /** GroupUpdateInviteResponseMessage isApproved */
            isApproved: boolean;

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateInviteResponseMessage. */
        type $Shape = SessionProtos.GroupUpdateInviteResponseMessage.$Properties;
    }

    /**
     * Properties of a GroupUpdateDeleteMemberContentMessage.
     * @deprecated Use SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties instead.
     */
    interface IGroupUpdateDeleteMemberContentMessage extends SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties {
    }

    /** Represents a GroupUpdateDeleteMemberContentMessage. */
    class GroupUpdateDeleteMemberContentMessage {

        /**
         * Constructs a new GroupUpdateDeleteMemberContentMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** GroupUpdateDeleteMemberContentMessage memberSessionIds. */
        memberSessionIds: string[];

        /** GroupUpdateDeleteMemberContentMessage messageHashes. */
        messageHashes: string[];

        /** GroupUpdateDeleteMemberContentMessage adminSignature. */
        adminSignature: Uint8Array;

        /**
         * Creates a new GroupUpdateDeleteMemberContentMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns GroupUpdateDeleteMemberContentMessage instance
         */
        static create(properties: SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape): SessionProtos.GroupUpdateDeleteMemberContentMessage & SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape;
        static create(properties?: SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties): SessionProtos.GroupUpdateDeleteMemberContentMessage;

        /**
         * Encodes the specified GroupUpdateDeleteMemberContentMessage message. Does not implicitly {@link SessionProtos.GroupUpdateDeleteMemberContentMessage.verify|verify} messages.
         * @param message GroupUpdateDeleteMemberContentMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a GroupUpdateDeleteMemberContentMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateDeleteMemberContentMessage & SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape} GroupUpdateDeleteMemberContentMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.GroupUpdateDeleteMemberContentMessage & SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape;
    }

    namespace GroupUpdateDeleteMemberContentMessage {

        /** Properties of a GroupUpdateDeleteMemberContentMessage. */
        interface $Properties {

            /** GroupUpdateDeleteMemberContentMessage memberSessionIds */
            memberSessionIds?: (string[]|null);

            /** GroupUpdateDeleteMemberContentMessage messageHashes */
            messageHashes?: (string[]|null);

            /** GroupUpdateDeleteMemberContentMessage adminSignature */
            adminSignature?: (Uint8Array|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a GroupUpdateDeleteMemberContentMessage. */
        type $Shape = SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties;
    }

    /**
     * Properties of a ProProof.
     * @deprecated Use SessionProtos.ProProof.$Properties instead.
     */
    interface IProProof extends SessionProtos.ProProof.$Properties {
    }

    /** Represents a ProProof. */
    class ProProof {

        /**
         * Constructs a new ProProof.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.ProProof.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** ProProof revocationTag. */
        revocationTag: Uint8Array;

        /** ProProof rotatingPublicKey. */
        rotatingPublicKey: Uint8Array;

        /** ProProof expiryUnixTs. */
        expiryUnixTs: number;

        /** ProProof sig. */
        sig: Uint8Array;

        /**
         * Creates a new ProProof instance using the specified properties.
         * @param [properties] Properties to set
         * @returns ProProof instance
         */
        static create(properties: SessionProtos.ProProof.$Shape): SessionProtos.ProProof & SessionProtos.ProProof.$Shape;
        static create(properties?: SessionProtos.ProProof.$Properties): SessionProtos.ProProof;

        /**
         * Encodes the specified ProProof message. Does not implicitly {@link SessionProtos.ProProof.verify|verify} messages.
         * @param message ProProof message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.ProProof.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a ProProof message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.ProProof & SessionProtos.ProProof.$Shape} ProProof
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.ProProof & SessionProtos.ProProof.$Shape;
    }

    namespace ProProof {

        /** Properties of a ProProof. */
        interface $Properties {

            /** ProProof revocationTag */
            revocationTag?: (Uint8Array|null);

            /** ProProof rotatingPublicKey */
            rotatingPublicKey?: (Uint8Array|null);

            /** ProProof expiryUnixTs */
            expiryUnixTs?: (number|null);

            /** ProProof sig */
            sig?: (Uint8Array|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a ProProof. */
        type $Shape = SessionProtos.ProProof.$Properties;
    }

    /**
     * Properties of a ProMessage.
     * @deprecated Use SessionProtos.ProMessage.$Properties instead.
     */
    interface IProMessage extends SessionProtos.ProMessage.$Properties {
    }

    /** Represents a ProMessage. */
    class ProMessage {

        /**
         * Constructs a new ProMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: SessionProtos.ProMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** ProMessage proof. */
        proof?: (SessionProtos.ProProof.$Properties|null);

        /** ProMessage profileBitset. */
        profileBitset: number;

        /** ProMessage msgBitset. */
        msgBitset: number;

        /**
         * Creates a new ProMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns ProMessage instance
         */
        static create(properties: SessionProtos.ProMessage.$Shape): SessionProtos.ProMessage & SessionProtos.ProMessage.$Shape;
        static create(properties?: SessionProtos.ProMessage.$Properties): SessionProtos.ProMessage;

        /**
         * Encodes the specified ProMessage message. Does not implicitly {@link SessionProtos.ProMessage.verify|verify} messages.
         * @param message ProMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: SessionProtos.ProMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a ProMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {SessionProtos.ProMessage & SessionProtos.ProMessage.$Shape} ProMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): SessionProtos.ProMessage & SessionProtos.ProMessage.$Shape;
    }

    namespace ProMessage {

        /** Properties of a ProMessage. */
        interface $Properties {

            /** ProMessage proof */
            proof?: (SessionProtos.ProProof.$Properties|null);

            /** ProMessage profileBitset */
            profileBitset?: (number|null);

            /** ProMessage msgBitset */
            msgBitset?: (number|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a ProMessage. */
        type $Shape = SessionProtos.ProMessage.$Properties;
    }
}

/** Namespace WebSocketProtos. */
export namespace WebSocketProtos {

    /**
     * Properties of a WebSocketRequestMessage.
     * @deprecated Use WebSocketProtos.WebSocketRequestMessage.$Properties instead.
     */
    interface IWebSocketRequestMessage extends WebSocketProtos.WebSocketRequestMessage.$Properties {
    }

    /** Represents a WebSocketRequestMessage. */
    class WebSocketRequestMessage {

        /**
         * Constructs a new WebSocketRequestMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: WebSocketProtos.WebSocketRequestMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** WebSocketRequestMessage verb. */
        verb: string;

        /** WebSocketRequestMessage path. */
        path: string;

        /** WebSocketRequestMessage body. */
        body: Uint8Array;

        /** WebSocketRequestMessage headers. */
        headers: string[];

        /** WebSocketRequestMessage requestId. */
        requestId: number;

        /**
         * Creates a new WebSocketRequestMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns WebSocketRequestMessage instance
         */
        static create(properties: WebSocketProtos.WebSocketRequestMessage.$Shape): WebSocketProtos.WebSocketRequestMessage & WebSocketProtos.WebSocketRequestMessage.$Shape;
        static create(properties?: WebSocketProtos.WebSocketRequestMessage.$Properties): WebSocketProtos.WebSocketRequestMessage;

        /**
         * Encodes the specified WebSocketRequestMessage message. Does not implicitly {@link WebSocketProtos.WebSocketRequestMessage.verify|verify} messages.
         * @param message WebSocketRequestMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: WebSocketProtos.WebSocketRequestMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a WebSocketRequestMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {WebSocketProtos.WebSocketRequestMessage & WebSocketProtos.WebSocketRequestMessage.$Shape} WebSocketRequestMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): WebSocketProtos.WebSocketRequestMessage & WebSocketProtos.WebSocketRequestMessage.$Shape;
    }

    namespace WebSocketRequestMessage {

        /** Properties of a WebSocketRequestMessage. */
        interface $Properties {

            /** WebSocketRequestMessage verb */
            verb?: (string|null);

            /** WebSocketRequestMessage path */
            path?: (string|null);

            /** WebSocketRequestMessage body */
            body?: (Uint8Array|null);

            /** WebSocketRequestMessage headers */
            headers?: (string[]|null);

            /** WebSocketRequestMessage requestId */
            requestId?: (number|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a WebSocketRequestMessage. */
        type $Shape = WebSocketProtos.WebSocketRequestMessage.$Properties;
    }

    /**
     * Properties of a WebSocketResponseMessage.
     * @deprecated Use WebSocketProtos.WebSocketResponseMessage.$Properties instead.
     */
    interface IWebSocketResponseMessage extends WebSocketProtos.WebSocketResponseMessage.$Properties {
    }

    /** Represents a WebSocketResponseMessage. */
    class WebSocketResponseMessage {

        /**
         * Constructs a new WebSocketResponseMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: WebSocketProtos.WebSocketResponseMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** WebSocketResponseMessage requestId. */
        requestId: number;

        /** WebSocketResponseMessage status. */
        status: number;

        /** WebSocketResponseMessage message. */
        message: string;

        /** WebSocketResponseMessage headers. */
        headers: string[];

        /** WebSocketResponseMessage body. */
        body: Uint8Array;

        /**
         * Creates a new WebSocketResponseMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns WebSocketResponseMessage instance
         */
        static create(properties: WebSocketProtos.WebSocketResponseMessage.$Shape): WebSocketProtos.WebSocketResponseMessage & WebSocketProtos.WebSocketResponseMessage.$Shape;
        static create(properties?: WebSocketProtos.WebSocketResponseMessage.$Properties): WebSocketProtos.WebSocketResponseMessage;

        /**
         * Encodes the specified WebSocketResponseMessage message. Does not implicitly {@link WebSocketProtos.WebSocketResponseMessage.verify|verify} messages.
         * @param message WebSocketResponseMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: WebSocketProtos.WebSocketResponseMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a WebSocketResponseMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {WebSocketProtos.WebSocketResponseMessage & WebSocketProtos.WebSocketResponseMessage.$Shape} WebSocketResponseMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): WebSocketProtos.WebSocketResponseMessage & WebSocketProtos.WebSocketResponseMessage.$Shape;
    }

    namespace WebSocketResponseMessage {

        /** Properties of a WebSocketResponseMessage. */
        interface $Properties {

            /** WebSocketResponseMessage requestId */
            requestId?: (number|null);

            /** WebSocketResponseMessage status */
            status?: (number|null);

            /** WebSocketResponseMessage message */
            message?: (string|null);

            /** WebSocketResponseMessage headers */
            headers?: (string[]|null);

            /** WebSocketResponseMessage body */
            body?: (Uint8Array|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a WebSocketResponseMessage. */
        type $Shape = WebSocketProtos.WebSocketResponseMessage.$Properties;
    }

    /**
     * Properties of a WebSocketMessage.
     * @deprecated Use WebSocketProtos.WebSocketMessage.$Properties instead.
     */
    interface IWebSocketMessage extends WebSocketProtos.WebSocketMessage.$Properties {
    }

    /** Represents a WebSocketMessage. */
    class WebSocketMessage {

        /**
         * Constructs a new WebSocketMessage.
         * @param [properties] Properties to set
         */
        constructor(properties?: WebSocketProtos.WebSocketMessage.$Properties);

        /** Unknown fields preserved while decoding when enabled */
        $unknowns?: Uint8Array[];

        /** WebSocketMessage type. */
        type: WebSocketProtos.WebSocketMessage.Type;

        /** WebSocketMessage request. */
        request?: (WebSocketProtos.WebSocketRequestMessage.$Properties|null);

        /** WebSocketMessage response. */
        response?: (WebSocketProtos.WebSocketResponseMessage.$Properties|null);

        /**
         * Creates a new WebSocketMessage instance using the specified properties.
         * @param [properties] Properties to set
         * @returns WebSocketMessage instance
         */
        static create(properties: WebSocketProtos.WebSocketMessage.$Shape): WebSocketProtos.WebSocketMessage & WebSocketProtos.WebSocketMessage.$Shape;
        static create(properties?: WebSocketProtos.WebSocketMessage.$Properties): WebSocketProtos.WebSocketMessage;

        /**
         * Encodes the specified WebSocketMessage message. Does not implicitly {@link WebSocketProtos.WebSocketMessage.verify|verify} messages.
         * @param message WebSocketMessage message or plain object to encode
         * @param [writer] Writer to encode to
         * @returns Writer
         */
        static encode(message: WebSocketProtos.WebSocketMessage.$Properties, writer?: $protobuf.Writer): $protobuf.Writer;

        /**
         * Decodes a WebSocketMessage message from the specified reader or buffer.
         * @param reader Reader or buffer to decode from
         * @param [length] Message length if known beforehand
         * @returns {WebSocketProtos.WebSocketMessage & WebSocketProtos.WebSocketMessage.$Shape} WebSocketMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        static decode(reader: ($protobuf.Reader|Uint8Array), length?: number): WebSocketProtos.WebSocketMessage & WebSocketProtos.WebSocketMessage.$Shape;
    }

    namespace WebSocketMessage {

        /** Properties of a WebSocketMessage. */
        interface $Properties {

            /** WebSocketMessage type */
            type?: (WebSocketProtos.WebSocketMessage.Type|null);

            /** WebSocketMessage request */
            request?: (WebSocketProtos.WebSocketRequestMessage.$Properties|null);

            /** WebSocketMessage response */
            response?: (WebSocketProtos.WebSocketResponseMessage.$Properties|null);

            /** Unknown fields preserved while decoding when enabled */
            $unknowns?: Uint8Array[];
        }

        /** Shape of a WebSocketMessage. */
        type $Shape = WebSocketProtos.WebSocketMessage.$Properties;

        /** Type enum. */
        enum Type {

            /** UNKNOWN value */
            UNKNOWN = 0,

            /** REQUEST value */
            REQUEST = 1,

            /** RESPONSE value */
            RESPONSE = 2
        }
    }
}
