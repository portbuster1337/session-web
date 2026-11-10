/*eslint-disable block-scoped-var, id-length, no-control-regex, no-magic-numbers, no-mixed-operators, no-prototype-builtins, no-redeclare, no-shadow, no-var, sort-vars, default-case, jsdoc/require-param*/
import $protobuf from "protobufjs/minimal.js";

// Common aliases
const $Reader = $protobuf.Reader, $Writer = $protobuf.Writer, $util = $protobuf.util;
const $Object = $util.global.Object, $undefined = $util.global.undefined, $Error = $util.global.Error, $RangeError = $util.global.RangeError;

// Exported root namespace
const $root = $protobuf.roots["default"] || ($protobuf.roots["default"] = {});

export const SessionProtos = $root.SessionProtos = (() => {

    /**
     * Namespace SessionProtos.
     * @exports SessionProtos
     * @namespace
     */
    const SessionProtos = {};

    SessionProtos.Envelope = (function() {

        /**
         * Properties of an Envelope.
         * @typedef {Object} SessionProtos.Envelope.$Properties
         * @property {SessionProtos.Envelope.Type} type Envelope type
         * @property {string|null} [source] Envelope source
         * @property {number|null} [sourceDevice] Envelope sourceDevice
         * @property {number} timestamp Envelope timestamp
         * @property {Uint8Array|null} [content] Envelope content
         * @property {number|null} [serverTimestamp] Envelope serverTimestamp
         * @property {Uint8Array|null} [proSig] Envelope proSig
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of an Envelope.
         * @memberof SessionProtos
         * @interface IEnvelope
         * @augments SessionProtos.Envelope.$Properties
         * @deprecated Use SessionProtos.Envelope.$Properties instead.
         */

        /**
         * Shape of an Envelope.
         * @typedef {SessionProtos.Envelope.$Properties} SessionProtos.Envelope.$Shape
         */

        /**
         * Constructs a new Envelope.
         * @memberof SessionProtos
         * @classdesc Represents an Envelope.
         * @constructor
         * @param {SessionProtos.Envelope.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const Envelope = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * Envelope type.
         * @member {SessionProtos.Envelope.Type} type
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.type = 6;

        /**
         * Envelope source.
         * @member {string} source
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.source = "";

        /**
         * Envelope sourceDevice.
         * @member {number} sourceDevice
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.sourceDevice = 0;

        /**
         * Envelope timestamp.
         * @member {number} timestamp
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Envelope content.
         * @member {Uint8Array} content
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.content = $util.newBuffer([]);

        /**
         * Envelope serverTimestamp.
         * @member {number} serverTimestamp
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.serverTimestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Envelope proSig.
         * @member {Uint8Array} proSig
         * @memberof SessionProtos.Envelope
         * @instance
         */
        Envelope.prototype.proSig = $util.newBuffer([]);

        /**
         * Creates a new Envelope instance using the specified properties.
         * @function create
         * @memberof SessionProtos.Envelope
         * @static
         * @param {SessionProtos.Envelope.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.Envelope} Envelope instance
         * @type {{
         *   (properties: SessionProtos.Envelope.$Shape): SessionProtos.Envelope & SessionProtos.Envelope.$Shape;
         *   (properties?: SessionProtos.Envelope.$Properties): SessionProtos.Envelope;
         * }}
         */
        Envelope.create = function(properties) {
            return new Envelope(properties);
        };

        /**
         * Encodes the specified Envelope message. Does not implicitly {@link SessionProtos.Envelope.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.Envelope
         * @static
         * @param {SessionProtos.Envelope.$Properties} message Envelope message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        Envelope.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.source != null && $Object.hasOwnProperty.call(message, "source"))
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.source);
            writer.uint32(/* id 5, wireType 0 =*/40).uint64(message.timestamp);
            if (message.sourceDevice != null && $Object.hasOwnProperty.call(message, "sourceDevice"))
                writer.uint32(/* id 7, wireType 0 =*/56).uint32(message.sourceDevice);
            if (message.content != null && $Object.hasOwnProperty.call(message, "content"))
                writer.uint32(/* id 8, wireType 2 =*/66).bytes(message.content);
            if (message.serverTimestamp != null && $Object.hasOwnProperty.call(message, "serverTimestamp"))
                writer.uint32(/* id 10, wireType 0 =*/80).uint64(message.serverTimestamp);
            if (message.proSig != null && $Object.hasOwnProperty.call(message, "proSig"))
                writer.uint32(/* id 11, wireType 2 =*/90).bytes(message.proSig);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes an Envelope message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.Envelope
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.Envelope & SessionProtos.Envelope.$Shape} Envelope
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        Envelope.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.Envelope();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.Envelope.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.source = reader.string();
                        continue;
                    }
                case 7: {
                        if (wireType !== 0)
                            break;
                        message.sourceDevice = reader.uint32();
                        continue;
                    }
                case 5: {
                        if (wireType !== 0)
                            break;
                        message.timestamp = reader.uint64();
                        continue;
                    }
                case 8: {
                        if (wireType !== 2)
                            break;
                        message.content = reader.bytes();
                        continue;
                    }
                case 10: {
                        if (wireType !== 0)
                            break;
                        message.serverTimestamp = reader.uint64();
                        continue;
                    }
                case 11: {
                        if (wireType !== 2)
                            break;
                        message.proSig = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "type"))
                throw $util.ProtocolError("missing required 'type'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "timestamp"))
                throw $util.ProtocolError("missing required 'timestamp'", { instance: message });
            return message;
        };

        /**
         * Type enum.
         * @name SessionProtos.Envelope.Type
         * @enum {number}
         * @property {number} SESSION_MESSAGE=6 SESSION_MESSAGE value
         * @property {number} CLOSED_GROUP_MESSAGE=7 CLOSED_GROUP_MESSAGE value
         */
        Envelope.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[6] = "SESSION_MESSAGE"] = 6;
            values[valuesById[7] = "CLOSED_GROUP_MESSAGE"] = 7;
            return values;
        })();

        return Envelope;
    })();

    SessionProtos.TypingMessage = (function() {

        /**
         * Properties of a TypingMessage.
         * @typedef {Object} SessionProtos.TypingMessage.$Properties
         * @property {number} timestamp TypingMessage timestamp
         * @property {SessionProtos.TypingMessage.Action} action TypingMessage action
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a TypingMessage.
         * @memberof SessionProtos
         * @interface ITypingMessage
         * @augments SessionProtos.TypingMessage.$Properties
         * @deprecated Use SessionProtos.TypingMessage.$Properties instead.
         */

        /**
         * Shape of a TypingMessage.
         * @typedef {SessionProtos.TypingMessage.$Properties} SessionProtos.TypingMessage.$Shape
         */

        /**
         * Constructs a new TypingMessage.
         * @memberof SessionProtos
         * @classdesc Represents a TypingMessage.
         * @constructor
         * @param {SessionProtos.TypingMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const TypingMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * TypingMessage timestamp.
         * @member {number} timestamp
         * @memberof SessionProtos.TypingMessage
         * @instance
         */
        TypingMessage.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * TypingMessage action.
         * @member {SessionProtos.TypingMessage.Action} action
         * @memberof SessionProtos.TypingMessage
         * @instance
         */
        TypingMessage.prototype.action = 0;

        /**
         * Creates a new TypingMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.TypingMessage
         * @static
         * @param {SessionProtos.TypingMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.TypingMessage} TypingMessage instance
         * @type {{
         *   (properties: SessionProtos.TypingMessage.$Shape): SessionProtos.TypingMessage & SessionProtos.TypingMessage.$Shape;
         *   (properties?: SessionProtos.TypingMessage.$Properties): SessionProtos.TypingMessage;
         * }}
         */
        TypingMessage.create = function(properties) {
            return new TypingMessage(properties);
        };

        /**
         * Encodes the specified TypingMessage message. Does not implicitly {@link SessionProtos.TypingMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.TypingMessage
         * @static
         * @param {SessionProtos.TypingMessage.$Properties} message TypingMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        TypingMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).uint64(message.timestamp);
            writer.uint32(/* id 2, wireType 0 =*/16).int32(message.action);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a TypingMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.TypingMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.TypingMessage & SessionProtos.TypingMessage.$Shape} TypingMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        TypingMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.TypingMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        message.timestamp = reader.uint64();
                        continue;
                    }
                case 2: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.TypingMessage.Action[value] !== $undefined)
                            message.action = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "timestamp"))
                throw $util.ProtocolError("missing required 'timestamp'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "action"))
                throw $util.ProtocolError("missing required 'action'", { instance: message });
            return message;
        };

        /**
         * Action enum.
         * @name SessionProtos.TypingMessage.Action
         * @enum {number}
         * @property {number} STARTED=0 STARTED value
         * @property {number} STOPPED=1 STOPPED value
         */
        TypingMessage.Action = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[0] = "STARTED"] = 0;
            values[valuesById[1] = "STOPPED"] = 1;
            return values;
        })();

        return TypingMessage;
    })();

    SessionProtos.UnsendRequest = (function() {

        /**
         * Properties of an UnsendRequest.
         * @typedef {Object} SessionProtos.UnsendRequest.$Properties
         * @property {number} timestamp UnsendRequest timestamp
         * @property {string} author UnsendRequest author
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of an UnsendRequest.
         * @memberof SessionProtos
         * @interface IUnsendRequest
         * @augments SessionProtos.UnsendRequest.$Properties
         * @deprecated Use SessionProtos.UnsendRequest.$Properties instead.
         */

        /**
         * Shape of an UnsendRequest.
         * @typedef {SessionProtos.UnsendRequest.$Properties} SessionProtos.UnsendRequest.$Shape
         */

        /**
         * Constructs a new UnsendRequest.
         * @memberof SessionProtos
         * @classdesc Represents an UnsendRequest.
         * @constructor
         * @param {SessionProtos.UnsendRequest.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const UnsendRequest = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * UnsendRequest timestamp.
         * @member {number} timestamp
         * @memberof SessionProtos.UnsendRequest
         * @instance
         */
        UnsendRequest.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * UnsendRequest author.
         * @member {string} author
         * @memberof SessionProtos.UnsendRequest
         * @instance
         */
        UnsendRequest.prototype.author = "";

        /**
         * Creates a new UnsendRequest instance using the specified properties.
         * @function create
         * @memberof SessionProtos.UnsendRequest
         * @static
         * @param {SessionProtos.UnsendRequest.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.UnsendRequest} UnsendRequest instance
         * @type {{
         *   (properties: SessionProtos.UnsendRequest.$Shape): SessionProtos.UnsendRequest & SessionProtos.UnsendRequest.$Shape;
         *   (properties?: SessionProtos.UnsendRequest.$Properties): SessionProtos.UnsendRequest;
         * }}
         */
        UnsendRequest.create = function(properties) {
            return new UnsendRequest(properties);
        };

        /**
         * Encodes the specified UnsendRequest message. Does not implicitly {@link SessionProtos.UnsendRequest.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.UnsendRequest
         * @static
         * @param {SessionProtos.UnsendRequest.$Properties} message UnsendRequest message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        UnsendRequest.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).uint64(message.timestamp);
            writer.uint32(/* id 2, wireType 2 =*/18).string(message.author);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes an UnsendRequest message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.UnsendRequest
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.UnsendRequest & SessionProtos.UnsendRequest.$Shape} UnsendRequest
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        UnsendRequest.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.UnsendRequest();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        message.timestamp = reader.uint64();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.author = reader.string();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "timestamp"))
                throw $util.ProtocolError("missing required 'timestamp'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "author"))
                throw $util.ProtocolError("missing required 'author'", { instance: message });
            return message;
        };

        return UnsendRequest;
    })();

    SessionProtos.MessageRequestResponse = (function() {

        /**
         * Properties of a MessageRequestResponse.
         * @typedef {Object} SessionProtos.MessageRequestResponse.$Properties
         * @property {boolean} isApproved MessageRequestResponse isApproved
         * @property {Uint8Array|null} [profileKey] MessageRequestResponse profileKey
         * @property {SessionProtos.LokiProfile.$Properties|null} [profile] MessageRequestResponse profile
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a MessageRequestResponse.
         * @memberof SessionProtos
         * @interface IMessageRequestResponse
         * @augments SessionProtos.MessageRequestResponse.$Properties
         * @deprecated Use SessionProtos.MessageRequestResponse.$Properties instead.
         */

        /**
         * Shape of a MessageRequestResponse.
         * @typedef {SessionProtos.MessageRequestResponse.$Properties} SessionProtos.MessageRequestResponse.$Shape
         */

        /**
         * Constructs a new MessageRequestResponse.
         * @memberof SessionProtos
         * @classdesc Represents a MessageRequestResponse.
         * @constructor
         * @param {SessionProtos.MessageRequestResponse.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const MessageRequestResponse = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * MessageRequestResponse isApproved.
         * @member {boolean} isApproved
         * @memberof SessionProtos.MessageRequestResponse
         * @instance
         */
        MessageRequestResponse.prototype.isApproved = false;

        /**
         * MessageRequestResponse profileKey.
         * @member {Uint8Array} profileKey
         * @memberof SessionProtos.MessageRequestResponse
         * @instance
         */
        MessageRequestResponse.prototype.profileKey = $util.newBuffer([]);

        /**
         * MessageRequestResponse profile.
         * @member {SessionProtos.LokiProfile.$Properties|null|undefined} profile
         * @memberof SessionProtos.MessageRequestResponse
         * @instance
         */
        MessageRequestResponse.prototype.profile = null;

        /**
         * Creates a new MessageRequestResponse instance using the specified properties.
         * @function create
         * @memberof SessionProtos.MessageRequestResponse
         * @static
         * @param {SessionProtos.MessageRequestResponse.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.MessageRequestResponse} MessageRequestResponse instance
         * @type {{
         *   (properties: SessionProtos.MessageRequestResponse.$Shape): SessionProtos.MessageRequestResponse & SessionProtos.MessageRequestResponse.$Shape;
         *   (properties?: SessionProtos.MessageRequestResponse.$Properties): SessionProtos.MessageRequestResponse;
         * }}
         */
        MessageRequestResponse.create = function(properties) {
            return new MessageRequestResponse(properties);
        };

        /**
         * Encodes the specified MessageRequestResponse message. Does not implicitly {@link SessionProtos.MessageRequestResponse.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.MessageRequestResponse
         * @static
         * @param {SessionProtos.MessageRequestResponse.$Properties} message MessageRequestResponse message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        MessageRequestResponse.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).bool(message.isApproved);
            if (message.profileKey != null && $Object.hasOwnProperty.call(message, "profileKey"))
                writer.uint32(/* id 2, wireType 2 =*/18).bytes(message.profileKey);
            if (message.profile != null && $Object.hasOwnProperty.call(message, "profile"))
                $root.SessionProtos.LokiProfile.encode(message.profile, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a MessageRequestResponse message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.MessageRequestResponse
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.MessageRequestResponse & SessionProtos.MessageRequestResponse.$Shape} MessageRequestResponse
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        MessageRequestResponse.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.MessageRequestResponse();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        message.isApproved = reader.bool();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.profileKey = reader.bytes();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.profile = $root.SessionProtos.LokiProfile.decode(reader, reader.size(), $undefined, _depth + 1, message.profile);
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "isApproved"))
                throw $util.ProtocolError("missing required 'isApproved'", { instance: message });
            return message;
        };

        return MessageRequestResponse;
    })();

    SessionProtos.Content = (function() {

        /**
         * Properties of a Content.
         * @typedef {Object} SessionProtos.Content.$Properties
         * @property {SessionProtos.DataMessage.$Properties|null} [dataMessage] Content dataMessage
         * @property {SessionProtos.CallMessage.$Properties|null} [callMessage] Content callMessage
         * @property {SessionProtos.ReceiptMessage.$Properties|null} [receiptMessage] Content receiptMessage
         * @property {SessionProtos.TypingMessage.$Properties|null} [typingMessage] Content typingMessage
         * @property {SessionProtos.DataExtractionNotification.$Properties|null} [dataExtractionNotification] Content dataExtractionNotification
         * @property {SessionProtos.UnsendRequest.$Properties|null} [unsendRequest] Content unsendRequest
         * @property {SessionProtos.MessageRequestResponse.$Properties|null} [messageRequestResponse] Content messageRequestResponse
         * @property {SessionProtos.SharedConfigMessage.$Properties|null} [sharedConfigMessage] Content sharedConfigMessage
         * @property {SessionProtos.Content.ExpirationType|null} [expirationType] Content expirationType
         * @property {number|null} [expirationTimer] Content expirationTimer
         * @property {number|null} [sigTimestamp] Content sigTimestamp
         * @property {SessionProtos.ProMessage.$Properties|null} [proMessage] Content proMessage
         * @property {Uint8Array|null} [proSigForCommunityMessageOnly] Content proSigForCommunityMessageOnly
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a Content.
         * @memberof SessionProtos
         * @interface IContent
         * @augments SessionProtos.Content.$Properties
         * @deprecated Use SessionProtos.Content.$Properties instead.
         */

        /**
         * Shape of a Content.
         * @typedef {SessionProtos.Content.$Properties} SessionProtos.Content.$Shape
         */

        /**
         * Constructs a new Content.
         * @memberof SessionProtos
         * @classdesc Represents a Content.
         * @constructor
         * @param {SessionProtos.Content.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const Content = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * Content dataMessage.
         * @member {SessionProtos.DataMessage.$Properties|null|undefined} dataMessage
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.dataMessage = null;

        /**
         * Content callMessage.
         * @member {SessionProtos.CallMessage.$Properties|null|undefined} callMessage
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.callMessage = null;

        /**
         * Content receiptMessage.
         * @member {SessionProtos.ReceiptMessage.$Properties|null|undefined} receiptMessage
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.receiptMessage = null;

        /**
         * Content typingMessage.
         * @member {SessionProtos.TypingMessage.$Properties|null|undefined} typingMessage
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.typingMessage = null;

        /**
         * Content dataExtractionNotification.
         * @member {SessionProtos.DataExtractionNotification.$Properties|null|undefined} dataExtractionNotification
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.dataExtractionNotification = null;

        /**
         * Content unsendRequest.
         * @member {SessionProtos.UnsendRequest.$Properties|null|undefined} unsendRequest
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.unsendRequest = null;

        /**
         * Content messageRequestResponse.
         * @member {SessionProtos.MessageRequestResponse.$Properties|null|undefined} messageRequestResponse
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.messageRequestResponse = null;

        /**
         * Content sharedConfigMessage.
         * @member {SessionProtos.SharedConfigMessage.$Properties|null|undefined} sharedConfigMessage
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.sharedConfigMessage = null;

        /**
         * Content expirationType.
         * @member {SessionProtos.Content.ExpirationType} expirationType
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.expirationType = 0;

        /**
         * Content expirationTimer.
         * @member {number} expirationTimer
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.expirationTimer = 0;

        /**
         * Content sigTimestamp.
         * @member {number} sigTimestamp
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.sigTimestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Content proMessage.
         * @member {SessionProtos.ProMessage.$Properties|null|undefined} proMessage
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.proMessage = null;

        /**
         * Content proSigForCommunityMessageOnly.
         * @member {Uint8Array} proSigForCommunityMessageOnly
         * @memberof SessionProtos.Content
         * @instance
         */
        Content.prototype.proSigForCommunityMessageOnly = $util.newBuffer([]);

        /**
         * Creates a new Content instance using the specified properties.
         * @function create
         * @memberof SessionProtos.Content
         * @static
         * @param {SessionProtos.Content.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.Content} Content instance
         * @type {{
         *   (properties: SessionProtos.Content.$Shape): SessionProtos.Content & SessionProtos.Content.$Shape;
         *   (properties?: SessionProtos.Content.$Properties): SessionProtos.Content;
         * }}
         */
        Content.create = function(properties) {
            return new Content(properties);
        };

        /**
         * Encodes the specified Content message. Does not implicitly {@link SessionProtos.Content.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.Content
         * @static
         * @param {SessionProtos.Content.$Properties} message Content message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        Content.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.dataMessage != null && $Object.hasOwnProperty.call(message, "dataMessage"))
                $root.SessionProtos.DataMessage.encode(message.dataMessage, writer.uint32(/* id 1, wireType 2 =*/10).fork(), _depth + 1).ldelim();
            if (message.callMessage != null && $Object.hasOwnProperty.call(message, "callMessage"))
                $root.SessionProtos.CallMessage.encode(message.callMessage, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
            if (message.receiptMessage != null && $Object.hasOwnProperty.call(message, "receiptMessage"))
                $root.SessionProtos.ReceiptMessage.encode(message.receiptMessage, writer.uint32(/* id 5, wireType 2 =*/42).fork(), _depth + 1).ldelim();
            if (message.typingMessage != null && $Object.hasOwnProperty.call(message, "typingMessage"))
                $root.SessionProtos.TypingMessage.encode(message.typingMessage, writer.uint32(/* id 6, wireType 2 =*/50).fork(), _depth + 1).ldelim();
            if (message.dataExtractionNotification != null && $Object.hasOwnProperty.call(message, "dataExtractionNotification"))
                $root.SessionProtos.DataExtractionNotification.encode(message.dataExtractionNotification, writer.uint32(/* id 8, wireType 2 =*/66).fork(), _depth + 1).ldelim();
            if (message.unsendRequest != null && $Object.hasOwnProperty.call(message, "unsendRequest"))
                $root.SessionProtos.UnsendRequest.encode(message.unsendRequest, writer.uint32(/* id 9, wireType 2 =*/74).fork(), _depth + 1).ldelim();
            if (message.messageRequestResponse != null && $Object.hasOwnProperty.call(message, "messageRequestResponse"))
                $root.SessionProtos.MessageRequestResponse.encode(message.messageRequestResponse, writer.uint32(/* id 10, wireType 2 =*/82).fork(), _depth + 1).ldelim();
            if (message.sharedConfigMessage != null && $Object.hasOwnProperty.call(message, "sharedConfigMessage"))
                $root.SessionProtos.SharedConfigMessage.encode(message.sharedConfigMessage, writer.uint32(/* id 11, wireType 2 =*/90).fork(), _depth + 1).ldelim();
            if (message.expirationType != null && $Object.hasOwnProperty.call(message, "expirationType"))
                writer.uint32(/* id 12, wireType 0 =*/96).int32(message.expirationType);
            if (message.expirationTimer != null && $Object.hasOwnProperty.call(message, "expirationTimer"))
                writer.uint32(/* id 13, wireType 0 =*/104).uint32(message.expirationTimer);
            if (message.sigTimestamp != null && $Object.hasOwnProperty.call(message, "sigTimestamp"))
                writer.uint32(/* id 15, wireType 0 =*/120).uint64(message.sigTimestamp);
            if (message.proMessage != null && $Object.hasOwnProperty.call(message, "proMessage"))
                $root.SessionProtos.ProMessage.encode(message.proMessage, writer.uint32(/* id 16, wireType 2 =*/130).fork(), _depth + 1).ldelim();
            if (message.proSigForCommunityMessageOnly != null && $Object.hasOwnProperty.call(message, "proSigForCommunityMessageOnly"))
                writer.uint32(/* id 17, wireType 2 =*/138).bytes(message.proSigForCommunityMessageOnly);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a Content message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.Content
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.Content & SessionProtos.Content.$Shape} Content
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        Content.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.Content();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.dataMessage = $root.SessionProtos.DataMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.dataMessage);
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.callMessage = $root.SessionProtos.CallMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.callMessage);
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        message.receiptMessage = $root.SessionProtos.ReceiptMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.receiptMessage);
                        continue;
                    }
                case 6: {
                        if (wireType !== 2)
                            break;
                        message.typingMessage = $root.SessionProtos.TypingMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.typingMessage);
                        continue;
                    }
                case 8: {
                        if (wireType !== 2)
                            break;
                        message.dataExtractionNotification = $root.SessionProtos.DataExtractionNotification.decode(reader, reader.size(), $undefined, _depth + 1, message.dataExtractionNotification);
                        continue;
                    }
                case 9: {
                        if (wireType !== 2)
                            break;
                        message.unsendRequest = $root.SessionProtos.UnsendRequest.decode(reader, reader.size(), $undefined, _depth + 1, message.unsendRequest);
                        continue;
                    }
                case 10: {
                        if (wireType !== 2)
                            break;
                        message.messageRequestResponse = $root.SessionProtos.MessageRequestResponse.decode(reader, reader.size(), $undefined, _depth + 1, message.messageRequestResponse);
                        continue;
                    }
                case 11: {
                        if (wireType !== 2)
                            break;
                        message.sharedConfigMessage = $root.SessionProtos.SharedConfigMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.sharedConfigMessage);
                        continue;
                    }
                case 12: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.Content.ExpirationType[value] !== $undefined)
                            message.expirationType = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 13: {
                        if (wireType !== 0)
                            break;
                        message.expirationTimer = reader.uint32();
                        continue;
                    }
                case 15: {
                        if (wireType !== 0)
                            break;
                        message.sigTimestamp = reader.uint64();
                        continue;
                    }
                case 16: {
                        if (wireType !== 2)
                            break;
                        message.proMessage = $root.SessionProtos.ProMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.proMessage);
                        continue;
                    }
                case 17: {
                        if (wireType !== 2)
                            break;
                        message.proSigForCommunityMessageOnly = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        /**
         * ExpirationType enum.
         * @name SessionProtos.Content.ExpirationType
         * @enum {number}
         * @property {number} UNKNOWN=0 UNKNOWN value
         * @property {number} DELETE_AFTER_READ=1 DELETE_AFTER_READ value
         * @property {number} DELETE_AFTER_SEND=2 DELETE_AFTER_SEND value
         */
        Content.ExpirationType = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[0] = "UNKNOWN"] = 0;
            values[valuesById[1] = "DELETE_AFTER_READ"] = 1;
            values[valuesById[2] = "DELETE_AFTER_SEND"] = 2;
            return values;
        })();

        return Content;
    })();

    SessionProtos.CallMessage = (function() {

        /**
         * Properties of a CallMessage.
         * @typedef {Object} SessionProtos.CallMessage.$Properties
         * @property {SessionProtos.CallMessage.Type} type CallMessage type
         * @property {Array.<string>|null} [sdps] CallMessage sdps
         * @property {Array.<number>|null} [sdpMLineIndexes] CallMessage sdpMLineIndexes
         * @property {Array.<string>|null} [sdpMids] CallMessage sdpMids
         * @property {string} uuid CallMessage uuid
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a CallMessage.
         * @memberof SessionProtos
         * @interface ICallMessage
         * @augments SessionProtos.CallMessage.$Properties
         * @deprecated Use SessionProtos.CallMessage.$Properties instead.
         */

        /**
         * Shape of a CallMessage.
         * @typedef {SessionProtos.CallMessage.$Properties} SessionProtos.CallMessage.$Shape
         */

        /**
         * Constructs a new CallMessage.
         * @memberof SessionProtos
         * @classdesc Represents a CallMessage.
         * @constructor
         * @param {SessionProtos.CallMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const CallMessage = function (properties) {
            this.sdps = [];
            this.sdpMLineIndexes = [];
            this.sdpMids = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * CallMessage type.
         * @member {SessionProtos.CallMessage.Type} type
         * @memberof SessionProtos.CallMessage
         * @instance
         */
        CallMessage.prototype.type = 6;

        /**
         * CallMessage sdps.
         * @member {Array.<string>} sdps
         * @memberof SessionProtos.CallMessage
         * @instance
         */
        CallMessage.prototype.sdps = $util.emptyArray;

        /**
         * CallMessage sdpMLineIndexes.
         * @member {Array.<number>} sdpMLineIndexes
         * @memberof SessionProtos.CallMessage
         * @instance
         */
        CallMessage.prototype.sdpMLineIndexes = $util.emptyArray;

        /**
         * CallMessage sdpMids.
         * @member {Array.<string>} sdpMids
         * @memberof SessionProtos.CallMessage
         * @instance
         */
        CallMessage.prototype.sdpMids = $util.emptyArray;

        /**
         * CallMessage uuid.
         * @member {string} uuid
         * @memberof SessionProtos.CallMessage
         * @instance
         */
        CallMessage.prototype.uuid = "";

        /**
         * Creates a new CallMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.CallMessage
         * @static
         * @param {SessionProtos.CallMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.CallMessage} CallMessage instance
         * @type {{
         *   (properties: SessionProtos.CallMessage.$Shape): SessionProtos.CallMessage & SessionProtos.CallMessage.$Shape;
         *   (properties?: SessionProtos.CallMessage.$Properties): SessionProtos.CallMessage;
         * }}
         */
        CallMessage.create = function(properties) {
            return new CallMessage(properties);
        };

        /**
         * Encodes the specified CallMessage message. Does not implicitly {@link SessionProtos.CallMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.CallMessage
         * @static
         * @param {SessionProtos.CallMessage.$Properties} message CallMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        CallMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.sdps != null && message.sdps.length)
                for (let i = 0; i < message.sdps.length; ++i)
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.sdps[i]);
            if (message.sdpMLineIndexes != null && message.sdpMLineIndexes.length)
                for (let i = 0; i < message.sdpMLineIndexes.length; ++i)
                    writer.uint32(/* id 3, wireType 0 =*/24).uint32(message.sdpMLineIndexes[i]);
            if (message.sdpMids != null && message.sdpMids.length)
                for (let i = 0; i < message.sdpMids.length; ++i)
                    writer.uint32(/* id 4, wireType 2 =*/34).string(message.sdpMids[i]);
            writer.uint32(/* id 5, wireType 2 =*/42).string(message.uuid);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a CallMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.CallMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.CallMessage & SessionProtos.CallMessage.$Shape} CallMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        CallMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.CallMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.CallMessage.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        if (!(message.sdps && message.sdps.length))
                            message.sdps = [];
                        message.sdps.push(reader.string());
                        continue;
                    }
                case 3: {
                        if (wireType === 2) {
                            if (!(message.sdpMLineIndexes && message.sdpMLineIndexes.length))
                                message.sdpMLineIndexes = [];
                            reader.uint32s(message.sdpMLineIndexes);
                            continue;
                        }
                        if (wireType !== 0)
                            break;
                        if (!(message.sdpMLineIndexes && message.sdpMLineIndexes.length))
                            message.sdpMLineIndexes = [];
                        message.sdpMLineIndexes.push(reader.uint32());
                        continue;
                    }
                case 4: {
                        if (wireType !== 2)
                            break;
                        if (!(message.sdpMids && message.sdpMids.length))
                            message.sdpMids = [];
                        message.sdpMids.push(reader.string());
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        message.uuid = reader.string();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "type"))
                throw $util.ProtocolError("missing required 'type'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "uuid"))
                throw $util.ProtocolError("missing required 'uuid'", { instance: message });
            return message;
        };

        /**
         * Type enum.
         * @name SessionProtos.CallMessage.Type
         * @enum {number}
         * @property {number} PRE_OFFER=6 PRE_OFFER value
         * @property {number} OFFER=1 OFFER value
         * @property {number} ANSWER=2 ANSWER value
         * @property {number} PROVISIONAL_ANSWER=3 PROVISIONAL_ANSWER value
         * @property {number} ICE_CANDIDATES=4 ICE_CANDIDATES value
         * @property {number} END_CALL=5 END_CALL value
         */
        CallMessage.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[6] = "PRE_OFFER"] = 6;
            values[valuesById[1] = "OFFER"] = 1;
            values[valuesById[2] = "ANSWER"] = 2;
            values[valuesById[3] = "PROVISIONAL_ANSWER"] = 3;
            values[valuesById[4] = "ICE_CANDIDATES"] = 4;
            values[valuesById[5] = "END_CALL"] = 5;
            return values;
        })();

        return CallMessage;
    })();

    SessionProtos.KeyPair = (function() {

        /**
         * Properties of a KeyPair.
         * @typedef {Object} SessionProtos.KeyPair.$Properties
         * @property {Uint8Array} publicKey KeyPair publicKey
         * @property {Uint8Array} privateKey KeyPair privateKey
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a KeyPair.
         * @memberof SessionProtos
         * @interface IKeyPair
         * @augments SessionProtos.KeyPair.$Properties
         * @deprecated Use SessionProtos.KeyPair.$Properties instead.
         */

        /**
         * Shape of a KeyPair.
         * @typedef {SessionProtos.KeyPair.$Properties} SessionProtos.KeyPair.$Shape
         */

        /**
         * Constructs a new KeyPair.
         * @memberof SessionProtos
         * @classdesc Represents a KeyPair.
         * @constructor
         * @param {SessionProtos.KeyPair.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const KeyPair = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * KeyPair publicKey.
         * @member {Uint8Array} publicKey
         * @memberof SessionProtos.KeyPair
         * @instance
         */
        KeyPair.prototype.publicKey = $util.newBuffer([]);

        /**
         * KeyPair privateKey.
         * @member {Uint8Array} privateKey
         * @memberof SessionProtos.KeyPair
         * @instance
         */
        KeyPair.prototype.privateKey = $util.newBuffer([]);

        /**
         * Creates a new KeyPair instance using the specified properties.
         * @function create
         * @memberof SessionProtos.KeyPair
         * @static
         * @param {SessionProtos.KeyPair.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.KeyPair} KeyPair instance
         * @type {{
         *   (properties: SessionProtos.KeyPair.$Shape): SessionProtos.KeyPair & SessionProtos.KeyPair.$Shape;
         *   (properties?: SessionProtos.KeyPair.$Properties): SessionProtos.KeyPair;
         * }}
         */
        KeyPair.create = function(properties) {
            return new KeyPair(properties);
        };

        /**
         * Encodes the specified KeyPair message. Does not implicitly {@link SessionProtos.KeyPair.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.KeyPair
         * @static
         * @param {SessionProtos.KeyPair.$Properties} message KeyPair message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        KeyPair.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 2 =*/10).bytes(message.publicKey);
            writer.uint32(/* id 2, wireType 2 =*/18).bytes(message.privateKey);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a KeyPair message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.KeyPair
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.KeyPair & SessionProtos.KeyPair.$Shape} KeyPair
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        KeyPair.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.KeyPair();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.publicKey = reader.bytes();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.privateKey = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "publicKey"))
                throw $util.ProtocolError("missing required 'publicKey'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "privateKey"))
                throw $util.ProtocolError("missing required 'privateKey'", { instance: message });
            return message;
        };

        return KeyPair;
    })();

    SessionProtos.DataExtractionNotification = (function() {

        /**
         * Properties of a DataExtractionNotification.
         * @typedef {Object} SessionProtos.DataExtractionNotification.$Properties
         * @property {SessionProtos.DataExtractionNotification.Type} type DataExtractionNotification type
         * @property {number|null} [timestamp] DataExtractionNotification timestamp
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a DataExtractionNotification.
         * @memberof SessionProtos
         * @interface IDataExtractionNotification
         * @augments SessionProtos.DataExtractionNotification.$Properties
         * @deprecated Use SessionProtos.DataExtractionNotification.$Properties instead.
         */

        /**
         * Shape of a DataExtractionNotification.
         * @typedef {SessionProtos.DataExtractionNotification.$Properties} SessionProtos.DataExtractionNotification.$Shape
         */

        /**
         * Constructs a new DataExtractionNotification.
         * @memberof SessionProtos
         * @classdesc Represents a DataExtractionNotification.
         * @constructor
         * @param {SessionProtos.DataExtractionNotification.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const DataExtractionNotification = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * DataExtractionNotification type.
         * @member {SessionProtos.DataExtractionNotification.Type} type
         * @memberof SessionProtos.DataExtractionNotification
         * @instance
         */
        DataExtractionNotification.prototype.type = 1;

        /**
         * DataExtractionNotification timestamp.
         * @member {number} timestamp
         * @memberof SessionProtos.DataExtractionNotification
         * @instance
         */
        DataExtractionNotification.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Creates a new DataExtractionNotification instance using the specified properties.
         * @function create
         * @memberof SessionProtos.DataExtractionNotification
         * @static
         * @param {SessionProtos.DataExtractionNotification.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.DataExtractionNotification} DataExtractionNotification instance
         * @type {{
         *   (properties: SessionProtos.DataExtractionNotification.$Shape): SessionProtos.DataExtractionNotification & SessionProtos.DataExtractionNotification.$Shape;
         *   (properties?: SessionProtos.DataExtractionNotification.$Properties): SessionProtos.DataExtractionNotification;
         * }}
         */
        DataExtractionNotification.create = function(properties) {
            return new DataExtractionNotification(properties);
        };

        /**
         * Encodes the specified DataExtractionNotification message. Does not implicitly {@link SessionProtos.DataExtractionNotification.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.DataExtractionNotification
         * @static
         * @param {SessionProtos.DataExtractionNotification.$Properties} message DataExtractionNotification message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        DataExtractionNotification.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.timestamp != null && $Object.hasOwnProperty.call(message, "timestamp"))
                writer.uint32(/* id 2, wireType 0 =*/16).uint64(message.timestamp);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a DataExtractionNotification message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.DataExtractionNotification
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.DataExtractionNotification & SessionProtos.DataExtractionNotification.$Shape} DataExtractionNotification
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        DataExtractionNotification.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.DataExtractionNotification();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.DataExtractionNotification.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 0)
                            break;
                        message.timestamp = reader.uint64();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "type"))
                throw $util.ProtocolError("missing required 'type'", { instance: message });
            return message;
        };

        /**
         * Type enum.
         * @name SessionProtos.DataExtractionNotification.Type
         * @enum {number}
         * @property {number} SCREENSHOT=1 SCREENSHOT value
         * @property {number} MEDIA_SAVED=2 MEDIA_SAVED value
         */
        DataExtractionNotification.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[1] = "SCREENSHOT"] = 1;
            values[valuesById[2] = "MEDIA_SAVED"] = 2;
            return values;
        })();

        return DataExtractionNotification;
    })();

    SessionProtos.LokiProfile = (function() {

        /**
         * Properties of a LokiProfile.
         * @typedef {Object} SessionProtos.LokiProfile.$Properties
         * @property {string|null} [displayName] LokiProfile displayName
         * @property {string|null} [profilePicture] LokiProfile profilePicture
         * @property {number|null} [lastUpdateSeconds] LokiProfile lastUpdateSeconds
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a LokiProfile.
         * @memberof SessionProtos
         * @interface ILokiProfile
         * @augments SessionProtos.LokiProfile.$Properties
         * @deprecated Use SessionProtos.LokiProfile.$Properties instead.
         */

        /**
         * Shape of a LokiProfile.
         * @typedef {SessionProtos.LokiProfile.$Properties} SessionProtos.LokiProfile.$Shape
         */

        /**
         * Constructs a new LokiProfile.
         * @memberof SessionProtos
         * @classdesc Represents a LokiProfile.
         * @constructor
         * @param {SessionProtos.LokiProfile.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const LokiProfile = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * LokiProfile displayName.
         * @member {string} displayName
         * @memberof SessionProtos.LokiProfile
         * @instance
         */
        LokiProfile.prototype.displayName = "";

        /**
         * LokiProfile profilePicture.
         * @member {string} profilePicture
         * @memberof SessionProtos.LokiProfile
         * @instance
         */
        LokiProfile.prototype.profilePicture = "";

        /**
         * LokiProfile lastUpdateSeconds.
         * @member {number} lastUpdateSeconds
         * @memberof SessionProtos.LokiProfile
         * @instance
         */
        LokiProfile.prototype.lastUpdateSeconds = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Creates a new LokiProfile instance using the specified properties.
         * @function create
         * @memberof SessionProtos.LokiProfile
         * @static
         * @param {SessionProtos.LokiProfile.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.LokiProfile} LokiProfile instance
         * @type {{
         *   (properties: SessionProtos.LokiProfile.$Shape): SessionProtos.LokiProfile & SessionProtos.LokiProfile.$Shape;
         *   (properties?: SessionProtos.LokiProfile.$Properties): SessionProtos.LokiProfile;
         * }}
         */
        LokiProfile.create = function(properties) {
            return new LokiProfile(properties);
        };

        /**
         * Encodes the specified LokiProfile message. Does not implicitly {@link SessionProtos.LokiProfile.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.LokiProfile
         * @static
         * @param {SessionProtos.LokiProfile.$Properties} message LokiProfile message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        LokiProfile.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.displayName != null && $Object.hasOwnProperty.call(message, "displayName"))
                writer.uint32(/* id 1, wireType 2 =*/10).string(message.displayName);
            if (message.profilePicture != null && $Object.hasOwnProperty.call(message, "profilePicture"))
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.profilePicture);
            if (message.lastUpdateSeconds != null && $Object.hasOwnProperty.call(message, "lastUpdateSeconds"))
                writer.uint32(/* id 3, wireType 0 =*/24).uint64(message.lastUpdateSeconds);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a LokiProfile message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.LokiProfile
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.LokiProfile & SessionProtos.LokiProfile.$Shape} LokiProfile
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        LokiProfile.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.LokiProfile();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.displayName = reader.string();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.profilePicture = reader.string();
                        continue;
                    }
                case 3: {
                        if (wireType !== 0)
                            break;
                        message.lastUpdateSeconds = reader.uint64();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return LokiProfile;
    })();

    SessionProtos.DataMessage = (function() {

        /**
         * Properties of a DataMessage.
         * @typedef {Object} SessionProtos.DataMessage.$Properties
         * @property {string|null} [body] DataMessage body
         * @property {Array.<SessionProtos.AttachmentPointer.$Properties>|null} [attachments] DataMessage attachments
         * @property {number|null} [flags] DataMessage flags
         * @property {Uint8Array|null} [profileKey] DataMessage profileKey
         * @property {number|null} [timestamp] DataMessage timestamp
         * @property {SessionProtos.DataMessage.Quote.$Properties|null} [quote] DataMessage quote
         * @property {Array.<SessionProtos.DataMessage.Preview.$Properties>|null} [preview] DataMessage preview
         * @property {SessionProtos.DataMessage.Reaction.$Properties|null} [reaction] DataMessage reaction
         * @property {SessionProtos.LokiProfile.$Properties|null} [profile] DataMessage profile
         * @property {SessionProtos.DataMessage.OpenGroupInvitation.$Properties|null} [openGroupInvitation] DataMessage openGroupInvitation
         * @property {string|null} [syncTarget] DataMessage syncTarget
         * @property {boolean|null} [blocksCommunityMessageRequests] DataMessage blocksCommunityMessageRequests
         * @property {SessionProtos.GroupUpdateMessage.$Properties|null} [groupUpdateMessage] DataMessage groupUpdateMessage
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a DataMessage.
         * @memberof SessionProtos
         * @interface IDataMessage
         * @augments SessionProtos.DataMessage.$Properties
         * @deprecated Use SessionProtos.DataMessage.$Properties instead.
         */

        /**
         * Shape of a DataMessage.
         * @typedef {SessionProtos.DataMessage.$Properties} SessionProtos.DataMessage.$Shape
         */

        /**
         * Constructs a new DataMessage.
         * @memberof SessionProtos
         * @classdesc Represents a DataMessage.
         * @constructor
         * @param {SessionProtos.DataMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const DataMessage = function (properties) {
            this.attachments = [];
            this.preview = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * DataMessage body.
         * @member {string} body
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.body = "";

        /**
         * DataMessage attachments.
         * @member {Array.<SessionProtos.AttachmentPointer.$Properties>} attachments
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.attachments = $util.emptyArray;

        /**
         * DataMessage flags.
         * @member {number} flags
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.flags = 0;

        /**
         * DataMessage profileKey.
         * @member {Uint8Array} profileKey
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.profileKey = $util.newBuffer([]);

        /**
         * DataMessage timestamp.
         * @member {number} timestamp
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * DataMessage quote.
         * @member {SessionProtos.DataMessage.Quote.$Properties|null|undefined} quote
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.quote = null;

        /**
         * DataMessage preview.
         * @member {Array.<SessionProtos.DataMessage.Preview.$Properties>} preview
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.preview = $util.emptyArray;

        /**
         * DataMessage reaction.
         * @member {SessionProtos.DataMessage.Reaction.$Properties|null|undefined} reaction
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.reaction = null;

        /**
         * DataMessage profile.
         * @member {SessionProtos.LokiProfile.$Properties|null|undefined} profile
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.profile = null;

        /**
         * DataMessage openGroupInvitation.
         * @member {SessionProtos.DataMessage.OpenGroupInvitation.$Properties|null|undefined} openGroupInvitation
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.openGroupInvitation = null;

        /**
         * DataMessage syncTarget.
         * @member {string} syncTarget
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.syncTarget = "";

        /**
         * DataMessage blocksCommunityMessageRequests.
         * @member {boolean} blocksCommunityMessageRequests
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.blocksCommunityMessageRequests = false;

        /**
         * DataMessage groupUpdateMessage.
         * @member {SessionProtos.GroupUpdateMessage.$Properties|null|undefined} groupUpdateMessage
         * @memberof SessionProtos.DataMessage
         * @instance
         */
        DataMessage.prototype.groupUpdateMessage = null;

        /**
         * Creates a new DataMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.DataMessage
         * @static
         * @param {SessionProtos.DataMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.DataMessage} DataMessage instance
         * @type {{
         *   (properties: SessionProtos.DataMessage.$Shape): SessionProtos.DataMessage & SessionProtos.DataMessage.$Shape;
         *   (properties?: SessionProtos.DataMessage.$Properties): SessionProtos.DataMessage;
         * }}
         */
        DataMessage.create = function(properties) {
            return new DataMessage(properties);
        };

        /**
         * Encodes the specified DataMessage message. Does not implicitly {@link SessionProtos.DataMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.DataMessage
         * @static
         * @param {SessionProtos.DataMessage.$Properties} message DataMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        DataMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.body != null && $Object.hasOwnProperty.call(message, "body"))
                writer.uint32(/* id 1, wireType 2 =*/10).string(message.body);
            if (message.attachments != null && message.attachments.length)
                for (let i = 0; i < message.attachments.length; ++i)
                    $root.SessionProtos.AttachmentPointer.encode(message.attachments[i], writer.uint32(/* id 2, wireType 2 =*/18).fork(), _depth + 1).ldelim();
            if (message.flags != null && $Object.hasOwnProperty.call(message, "flags"))
                writer.uint32(/* id 4, wireType 0 =*/32).uint32(message.flags);
            if (message.profileKey != null && $Object.hasOwnProperty.call(message, "profileKey"))
                writer.uint32(/* id 6, wireType 2 =*/50).bytes(message.profileKey);
            if (message.timestamp != null && $Object.hasOwnProperty.call(message, "timestamp"))
                writer.uint32(/* id 7, wireType 0 =*/56).uint64(message.timestamp);
            if (message.quote != null && $Object.hasOwnProperty.call(message, "quote"))
                $root.SessionProtos.DataMessage.Quote.encode(message.quote, writer.uint32(/* id 8, wireType 2 =*/66).fork(), _depth + 1).ldelim();
            if (message.preview != null && message.preview.length)
                for (let i = 0; i < message.preview.length; ++i)
                    $root.SessionProtos.DataMessage.Preview.encode(message.preview[i], writer.uint32(/* id 10, wireType 2 =*/82).fork(), _depth + 1).ldelim();
            if (message.reaction != null && $Object.hasOwnProperty.call(message, "reaction"))
                $root.SessionProtos.DataMessage.Reaction.encode(message.reaction, writer.uint32(/* id 11, wireType 2 =*/90).fork(), _depth + 1).ldelim();
            if (message.profile != null && $Object.hasOwnProperty.call(message, "profile"))
                $root.SessionProtos.LokiProfile.encode(message.profile, writer.uint32(/* id 101, wireType 2 =*/810).fork(), _depth + 1).ldelim();
            if (message.openGroupInvitation != null && $Object.hasOwnProperty.call(message, "openGroupInvitation"))
                $root.SessionProtos.DataMessage.OpenGroupInvitation.encode(message.openGroupInvitation, writer.uint32(/* id 102, wireType 2 =*/818).fork(), _depth + 1).ldelim();
            if (message.syncTarget != null && $Object.hasOwnProperty.call(message, "syncTarget"))
                writer.uint32(/* id 105, wireType 2 =*/842).string(message.syncTarget);
            if (message.blocksCommunityMessageRequests != null && $Object.hasOwnProperty.call(message, "blocksCommunityMessageRequests"))
                writer.uint32(/* id 106, wireType 0 =*/848).bool(message.blocksCommunityMessageRequests);
            if (message.groupUpdateMessage != null && $Object.hasOwnProperty.call(message, "groupUpdateMessage"))
                $root.SessionProtos.GroupUpdateMessage.encode(message.groupUpdateMessage, writer.uint32(/* id 120, wireType 2 =*/962).fork(), _depth + 1).ldelim();
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a DataMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.DataMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.DataMessage & SessionProtos.DataMessage.$Shape} DataMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        DataMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.DataMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.body = reader.string();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        if (!(message.attachments && message.attachments.length))
                            message.attachments = [];
                        message.attachments.push($root.SessionProtos.AttachmentPointer.decode(reader, reader.size(), $undefined, _depth + 1));
                        continue;
                    }
                case 4: {
                        if (wireType !== 0)
                            break;
                        message.flags = reader.uint32();
                        continue;
                    }
                case 6: {
                        if (wireType !== 2)
                            break;
                        message.profileKey = reader.bytes();
                        continue;
                    }
                case 7: {
                        if (wireType !== 0)
                            break;
                        message.timestamp = reader.uint64();
                        continue;
                    }
                case 8: {
                        if (wireType !== 2)
                            break;
                        message.quote = $root.SessionProtos.DataMessage.Quote.decode(reader, reader.size(), $undefined, _depth + 1, message.quote);
                        continue;
                    }
                case 10: {
                        if (wireType !== 2)
                            break;
                        if (!(message.preview && message.preview.length))
                            message.preview = [];
                        message.preview.push($root.SessionProtos.DataMessage.Preview.decode(reader, reader.size(), $undefined, _depth + 1));
                        continue;
                    }
                case 11: {
                        if (wireType !== 2)
                            break;
                        message.reaction = $root.SessionProtos.DataMessage.Reaction.decode(reader, reader.size(), $undefined, _depth + 1, message.reaction);
                        continue;
                    }
                case 101: {
                        if (wireType !== 2)
                            break;
                        message.profile = $root.SessionProtos.LokiProfile.decode(reader, reader.size(), $undefined, _depth + 1, message.profile);
                        continue;
                    }
                case 102: {
                        if (wireType !== 2)
                            break;
                        message.openGroupInvitation = $root.SessionProtos.DataMessage.OpenGroupInvitation.decode(reader, reader.size(), $undefined, _depth + 1, message.openGroupInvitation);
                        continue;
                    }
                case 105: {
                        if (wireType !== 2)
                            break;
                        message.syncTarget = reader.string();
                        continue;
                    }
                case 106: {
                        if (wireType !== 0)
                            break;
                        message.blocksCommunityMessageRequests = reader.bool();
                        continue;
                    }
                case 120: {
                        if (wireType !== 2)
                            break;
                        message.groupUpdateMessage = $root.SessionProtos.GroupUpdateMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.groupUpdateMessage);
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        /**
         * Flags enum.
         * @name SessionProtos.DataMessage.Flags
         * @enum {number}
         * @property {number} EXPIRATION_TIMER_UPDATE=2 EXPIRATION_TIMER_UPDATE value
         */
        DataMessage.Flags = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[2] = "EXPIRATION_TIMER_UPDATE"] = 2;
            return values;
        })();

        DataMessage.Quote = (function() {

            /**
             * Properties of a Quote.
             * @typedef {Object} SessionProtos.DataMessage.Quote.$Properties
             * @property {number} id Quote id
             * @property {string} author Quote author
             * @property {string|null} [text] Quote text
             * @property {Array.<SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties>|null} [attachments] Quote attachments
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of a Quote.
             * @memberof SessionProtos.DataMessage
             * @interface IQuote
             * @augments SessionProtos.DataMessage.Quote.$Properties
             * @deprecated Use SessionProtos.DataMessage.Quote.$Properties instead.
             */

            /**
             * Shape of a Quote.
             * @typedef {SessionProtos.DataMessage.Quote.$Properties} SessionProtos.DataMessage.Quote.$Shape
             */

            /**
             * Constructs a new Quote.
             * @memberof SessionProtos.DataMessage
             * @classdesc Represents a Quote.
             * @constructor
             * @param {SessionProtos.DataMessage.Quote.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const Quote = function (properties) {
                this.attachments = [];
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * Quote id.
             * @member {number} id
             * @memberof SessionProtos.DataMessage.Quote
             * @instance
             */
            Quote.prototype.id = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

            /**
             * Quote author.
             * @member {string} author
             * @memberof SessionProtos.DataMessage.Quote
             * @instance
             */
            Quote.prototype.author = "";

            /**
             * Quote text.
             * @member {string} text
             * @memberof SessionProtos.DataMessage.Quote
             * @instance
             */
            Quote.prototype.text = "";

            /**
             * Quote attachments.
             * @member {Array.<SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties>} attachments
             * @memberof SessionProtos.DataMessage.Quote
             * @instance
             */
            Quote.prototype.attachments = $util.emptyArray;

            /**
             * Creates a new Quote instance using the specified properties.
             * @function create
             * @memberof SessionProtos.DataMessage.Quote
             * @static
             * @param {SessionProtos.DataMessage.Quote.$Properties=} [properties] Properties to set
             * @returns {SessionProtos.DataMessage.Quote} Quote instance
             * @type {{
             *   (properties: SessionProtos.DataMessage.Quote.$Shape): SessionProtos.DataMessage.Quote & SessionProtos.DataMessage.Quote.$Shape;
             *   (properties?: SessionProtos.DataMessage.Quote.$Properties): SessionProtos.DataMessage.Quote;
             * }}
             */
            Quote.create = function(properties) {
                return new Quote(properties);
            };

            /**
             * Encodes the specified Quote message. Does not implicitly {@link SessionProtos.DataMessage.Quote.verify|verify} messages.
             * @function encode
             * @memberof SessionProtos.DataMessage.Quote
             * @static
             * @param {SessionProtos.DataMessage.Quote.$Properties} message Quote message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            Quote.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                writer.uint32(/* id 1, wireType 0 =*/8).uint64(message.id);
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.author);
                if (message.text != null && $Object.hasOwnProperty.call(message, "text"))
                    writer.uint32(/* id 3, wireType 2 =*/26).string(message.text);
                if (message.attachments != null && message.attachments.length)
                    for (let i = 0; i < message.attachments.length; ++i)
                        $root.SessionProtos.DataMessage.Quote.QuotedAttachment.encode(message.attachments[i], writer.uint32(/* id 4, wireType 2 =*/34).fork(), _depth + 1).ldelim();
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Decodes a Quote message from the specified reader or buffer.
             * @function decode
             * @memberof SessionProtos.DataMessage.Quote
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.Quote & SessionProtos.DataMessage.Quote.$Shape} Quote
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            Quote.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end, message;
                if (length === $undefined)
                    end = reader.len;
                else {
                    end = reader.pos + length;
                    if (end > reader.len)
                        throw $RangeError("index out of range");
                    length = reader.len;
                    reader.len = end;
                }
                message = _target || new $root.SessionProtos.DataMessage.Quote();
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 0)
                                break;
                            message.id = reader.uint64();
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            message.author = reader.string();
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            message.text = reader.string();
                            continue;
                        }
                    case 4: {
                            if (wireType !== 2)
                                break;
                            if (!(message.attachments && message.attachments.length))
                                message.attachments = [];
                            message.attachments.push($root.SessionProtos.DataMessage.Quote.QuotedAttachment.decode(reader, reader.size(), $undefined, _depth + 1));
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (length !== $undefined) {
                    if (reader.pos !== end)
                        throw $RangeError("index out of range");
                    reader.len = length;
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                if (!$Object.hasOwnProperty.call(message, "id"))
                    throw $util.ProtocolError("missing required 'id'", { instance: message });
                if (!$Object.hasOwnProperty.call(message, "author"))
                    throw $util.ProtocolError("missing required 'author'", { instance: message });
                return message;
            };

            Quote.QuotedAttachment = (function() {

                /**
                 * Properties of a QuotedAttachment.
                 * @typedef {Object} SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties
                 * @property {string|null} [contentType] QuotedAttachment contentType
                 * @property {string|null} [fileName] QuotedAttachment fileName
                 * @property {SessionProtos.AttachmentPointer.$Properties|null} [thumbnail] QuotedAttachment thumbnail
                 * @property {number|null} [flags] QuotedAttachment flags
                 * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
                 */

                /**
                 * Properties of a QuotedAttachment.
                 * @memberof SessionProtos.DataMessage.Quote
                 * @interface IQuotedAttachment
                 * @augments SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties
                 * @deprecated Use SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties instead.
                 */

                /**
                 * Shape of a QuotedAttachment.
                 * @typedef {SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties} SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape
                 */

                /**
                 * Constructs a new QuotedAttachment.
                 * @memberof SessionProtos.DataMessage.Quote
                 * @classdesc Represents a QuotedAttachment.
                 * @constructor
                 * @param {SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties=} [properties] Properties to set
                 * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
                 */
                const QuotedAttachment = function (properties) {
                    if (properties)
                        for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                            if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                this[keys[i]] = properties[keys[i]];
                };

                /**
                 * QuotedAttachment contentType.
                 * @member {string} contentType
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @instance
                 */
                QuotedAttachment.prototype.contentType = "";

                /**
                 * QuotedAttachment fileName.
                 * @member {string} fileName
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @instance
                 */
                QuotedAttachment.prototype.fileName = "";

                /**
                 * QuotedAttachment thumbnail.
                 * @member {SessionProtos.AttachmentPointer.$Properties|null|undefined} thumbnail
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @instance
                 */
                QuotedAttachment.prototype.thumbnail = null;

                /**
                 * QuotedAttachment flags.
                 * @member {number} flags
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @instance
                 */
                QuotedAttachment.prototype.flags = 0;

                /**
                 * Creates a new QuotedAttachment instance using the specified properties.
                 * @function create
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @static
                 * @param {SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties=} [properties] Properties to set
                 * @returns {SessionProtos.DataMessage.Quote.QuotedAttachment} QuotedAttachment instance
                 * @type {{
                 *   (properties: SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape): SessionProtos.DataMessage.Quote.QuotedAttachment & SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape;
                 *   (properties?: SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties): SessionProtos.DataMessage.Quote.QuotedAttachment;
                 * }}
                 */
                QuotedAttachment.create = function(properties) {
                    return new QuotedAttachment(properties);
                };

                /**
                 * Encodes the specified QuotedAttachment message. Does not implicitly {@link SessionProtos.DataMessage.Quote.QuotedAttachment.verify|verify} messages.
                 * @function encode
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @static
                 * @param {SessionProtos.DataMessage.Quote.QuotedAttachment.$Properties} message QuotedAttachment message or plain object to encode
                 * @param {$protobuf.Writer} [writer] Writer to encode to
                 * @returns {$protobuf.Writer} Writer
                 */
                QuotedAttachment.encode = function (message, writer, _depth) {
                    if (!writer)
                        writer = $Writer.create();
                    if (_depth === $undefined)
                        _depth = 0;
                    if (_depth > $util.recursionLimit)
                        throw $Error("max depth exceeded");
                    if (message.contentType != null && $Object.hasOwnProperty.call(message, "contentType"))
                        writer.uint32(/* id 1, wireType 2 =*/10).string(message.contentType);
                    if (message.fileName != null && $Object.hasOwnProperty.call(message, "fileName"))
                        writer.uint32(/* id 2, wireType 2 =*/18).string(message.fileName);
                    if (message.thumbnail != null && $Object.hasOwnProperty.call(message, "thumbnail"))
                        $root.SessionProtos.AttachmentPointer.encode(message.thumbnail, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
                    if (message.flags != null && $Object.hasOwnProperty.call(message, "flags"))
                        writer.uint32(/* id 4, wireType 0 =*/32).uint32(message.flags);
                    if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                        for (let i = 0; i < message.$unknowns.length; ++i)
                            writer.raw(message.$unknowns[i]);
                    return writer;
                };

                /**
                 * Decodes a QuotedAttachment message from the specified reader or buffer.
                 * @function decode
                 * @memberof SessionProtos.DataMessage.Quote.QuotedAttachment
                 * @static
                 * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
                 * @param {number} [length] Message length if known beforehand
                 * @returns {SessionProtos.DataMessage.Quote.QuotedAttachment & SessionProtos.DataMessage.Quote.QuotedAttachment.$Shape} QuotedAttachment
                 * @throws {Error} If the payload is not a reader or valid buffer
                 * @throws {$protobuf.util.ProtocolError} If required fields are missing
                 */
                QuotedAttachment.decode = function (reader, length, _end, _depth, _target) {
                    if (!(reader instanceof $Reader))
                        reader = $Reader.create(reader);
                    if (_depth === $undefined)
                        _depth = 0;
                    if (_depth > $Reader.recursionLimit)
                        throw $Error("max depth exceeded");
                    let end, message;
                    if (length === $undefined)
                        end = reader.len;
                    else {
                        end = reader.pos + length;
                        if (end > reader.len)
                            throw $RangeError("index out of range");
                        length = reader.len;
                        reader.len = end;
                    }
                    message = _target || new $root.SessionProtos.DataMessage.Quote.QuotedAttachment();
                    while (reader.pos < end) {
                        let start = reader.pos;
                        let tag = reader.tag();
                        if (tag === _end) {
                            _end = $undefined;
                            break;
                        }
                        let wireType = tag & 7;
                        switch (tag >>>= 3) {
                        case 1: {
                                if (wireType !== 2)
                                    break;
                                message.contentType = reader.string();
                                continue;
                            }
                        case 2: {
                                if (wireType !== 2)
                                    break;
                                message.fileName = reader.string();
                                continue;
                            }
                        case 3: {
                                if (wireType !== 2)
                                    break;
                                message.thumbnail = $root.SessionProtos.AttachmentPointer.decode(reader, reader.size(), $undefined, _depth + 1, message.thumbnail);
                                continue;
                            }
                        case 4: {
                                if (wireType !== 0)
                                    break;
                                message.flags = reader.uint32();
                                continue;
                            }
                        }
                        reader.skipType(wireType, _depth, tag);
                        if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                    }
                    if (length !== $undefined) {
                        if (reader.pos !== end)
                            throw $RangeError("index out of range");
                        reader.len = length;
                    }
                    if (_end !== $undefined)
                        throw $Error("missing end group");
                    return message;
                };

                /**
                 * Flags enum.
                 * @name SessionProtos.DataMessage.Quote.QuotedAttachment.Flags
                 * @enum {number}
                 * @property {number} VOICE_MESSAGE=1 VOICE_MESSAGE value
                 */
                QuotedAttachment.Flags = (function() {
                    const valuesById = $Object.create(null), values = $Object.create(valuesById);
                    values[valuesById[1] = "VOICE_MESSAGE"] = 1;
                    return values;
                })();

                return QuotedAttachment;
            })();

            return Quote;
        })();

        DataMessage.Preview = (function() {

            /**
             * Properties of a Preview.
             * @typedef {Object} SessionProtos.DataMessage.Preview.$Properties
             * @property {string} url Preview url
             * @property {string|null} [title] Preview title
             * @property {SessionProtos.AttachmentPointer.$Properties|null} [image] Preview image
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of a Preview.
             * @memberof SessionProtos.DataMessage
             * @interface IPreview
             * @augments SessionProtos.DataMessage.Preview.$Properties
             * @deprecated Use SessionProtos.DataMessage.Preview.$Properties instead.
             */

            /**
             * Shape of a Preview.
             * @typedef {SessionProtos.DataMessage.Preview.$Properties} SessionProtos.DataMessage.Preview.$Shape
             */

            /**
             * Constructs a new Preview.
             * @memberof SessionProtos.DataMessage
             * @classdesc Represents a Preview.
             * @constructor
             * @param {SessionProtos.DataMessage.Preview.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const Preview = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * Preview url.
             * @member {string} url
             * @memberof SessionProtos.DataMessage.Preview
             * @instance
             */
            Preview.prototype.url = "";

            /**
             * Preview title.
             * @member {string} title
             * @memberof SessionProtos.DataMessage.Preview
             * @instance
             */
            Preview.prototype.title = "";

            /**
             * Preview image.
             * @member {SessionProtos.AttachmentPointer.$Properties|null|undefined} image
             * @memberof SessionProtos.DataMessage.Preview
             * @instance
             */
            Preview.prototype.image = null;

            /**
             * Creates a new Preview instance using the specified properties.
             * @function create
             * @memberof SessionProtos.DataMessage.Preview
             * @static
             * @param {SessionProtos.DataMessage.Preview.$Properties=} [properties] Properties to set
             * @returns {SessionProtos.DataMessage.Preview} Preview instance
             * @type {{
             *   (properties: SessionProtos.DataMessage.Preview.$Shape): SessionProtos.DataMessage.Preview & SessionProtos.DataMessage.Preview.$Shape;
             *   (properties?: SessionProtos.DataMessage.Preview.$Properties): SessionProtos.DataMessage.Preview;
             * }}
             */
            Preview.create = function(properties) {
                return new Preview(properties);
            };

            /**
             * Encodes the specified Preview message. Does not implicitly {@link SessionProtos.DataMessage.Preview.verify|verify} messages.
             * @function encode
             * @memberof SessionProtos.DataMessage.Preview
             * @static
             * @param {SessionProtos.DataMessage.Preview.$Properties} message Preview message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            Preview.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                writer.uint32(/* id 1, wireType 2 =*/10).string(message.url);
                if (message.title != null && $Object.hasOwnProperty.call(message, "title"))
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.title);
                if (message.image != null && $Object.hasOwnProperty.call(message, "image"))
                    $root.SessionProtos.AttachmentPointer.encode(message.image, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Decodes a Preview message from the specified reader or buffer.
             * @function decode
             * @memberof SessionProtos.DataMessage.Preview
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.Preview & SessionProtos.DataMessage.Preview.$Shape} Preview
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            Preview.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end, message;
                if (length === $undefined)
                    end = reader.len;
                else {
                    end = reader.pos + length;
                    if (end > reader.len)
                        throw $RangeError("index out of range");
                    length = reader.len;
                    reader.len = end;
                }
                message = _target || new $root.SessionProtos.DataMessage.Preview();
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            message.url = reader.string();
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            message.title = reader.string();
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            message.image = $root.SessionProtos.AttachmentPointer.decode(reader, reader.size(), $undefined, _depth + 1, message.image);
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (length !== $undefined) {
                    if (reader.pos !== end)
                        throw $RangeError("index out of range");
                    reader.len = length;
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                if (!$Object.hasOwnProperty.call(message, "url"))
                    throw $util.ProtocolError("missing required 'url'", { instance: message });
                return message;
            };

            return Preview;
        })();

        DataMessage.Reaction = (function() {

            /**
             * Properties of a Reaction.
             * @typedef {Object} SessionProtos.DataMessage.Reaction.$Properties
             * @property {number} id Reaction id
             * @property {string} author Reaction author
             * @property {string|null} [emoji] Reaction emoji
             * @property {SessionProtos.DataMessage.Reaction.Action} action Reaction action
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of a Reaction.
             * @memberof SessionProtos.DataMessage
             * @interface IReaction
             * @augments SessionProtos.DataMessage.Reaction.$Properties
             * @deprecated Use SessionProtos.DataMessage.Reaction.$Properties instead.
             */

            /**
             * Shape of a Reaction.
             * @typedef {SessionProtos.DataMessage.Reaction.$Properties} SessionProtos.DataMessage.Reaction.$Shape
             */

            /**
             * Constructs a new Reaction.
             * @memberof SessionProtos.DataMessage
             * @classdesc Represents a Reaction.
             * @constructor
             * @param {SessionProtos.DataMessage.Reaction.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const Reaction = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * Reaction id.
             * @member {number} id
             * @memberof SessionProtos.DataMessage.Reaction
             * @instance
             */
            Reaction.prototype.id = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

            /**
             * Reaction author.
             * @member {string} author
             * @memberof SessionProtos.DataMessage.Reaction
             * @instance
             */
            Reaction.prototype.author = "";

            /**
             * Reaction emoji.
             * @member {string} emoji
             * @memberof SessionProtos.DataMessage.Reaction
             * @instance
             */
            Reaction.prototype.emoji = "";

            /**
             * Reaction action.
             * @member {SessionProtos.DataMessage.Reaction.Action} action
             * @memberof SessionProtos.DataMessage.Reaction
             * @instance
             */
            Reaction.prototype.action = 0;

            /**
             * Creates a new Reaction instance using the specified properties.
             * @function create
             * @memberof SessionProtos.DataMessage.Reaction
             * @static
             * @param {SessionProtos.DataMessage.Reaction.$Properties=} [properties] Properties to set
             * @returns {SessionProtos.DataMessage.Reaction} Reaction instance
             * @type {{
             *   (properties: SessionProtos.DataMessage.Reaction.$Shape): SessionProtos.DataMessage.Reaction & SessionProtos.DataMessage.Reaction.$Shape;
             *   (properties?: SessionProtos.DataMessage.Reaction.$Properties): SessionProtos.DataMessage.Reaction;
             * }}
             */
            Reaction.create = function(properties) {
                return new Reaction(properties);
            };

            /**
             * Encodes the specified Reaction message. Does not implicitly {@link SessionProtos.DataMessage.Reaction.verify|verify} messages.
             * @function encode
             * @memberof SessionProtos.DataMessage.Reaction
             * @static
             * @param {SessionProtos.DataMessage.Reaction.$Properties} message Reaction message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            Reaction.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                writer.uint32(/* id 1, wireType 0 =*/8).uint64(message.id);
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.author);
                if (message.emoji != null && $Object.hasOwnProperty.call(message, "emoji"))
                    writer.uint32(/* id 3, wireType 2 =*/26).string(message.emoji);
                writer.uint32(/* id 4, wireType 0 =*/32).int32(message.action);
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Decodes a Reaction message from the specified reader or buffer.
             * @function decode
             * @memberof SessionProtos.DataMessage.Reaction
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.Reaction & SessionProtos.DataMessage.Reaction.$Shape} Reaction
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            Reaction.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end, message, value;
                if (length === $undefined)
                    end = reader.len;
                else {
                    end = reader.pos + length;
                    if (end > reader.len)
                        throw $RangeError("index out of range");
                    length = reader.len;
                    reader.len = end;
                }
                message = _target || new $root.SessionProtos.DataMessage.Reaction();
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 0)
                                break;
                            message.id = reader.uint64();
                            continue;
                        }
                    case 2: {
                            if (wireType !== 2)
                                break;
                            message.author = reader.string();
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            message.emoji = reader.string();
                            continue;
                        }
                    case 4: {
                            if (wireType !== 0)
                                break;
                            value = reader.int32();
                            if ($root.SessionProtos.DataMessage.Reaction.Action[value] !== $undefined)
                                message.action = value;
                            else if (!reader.discardUnknown) {
                                $util.makeProp(message, "$unknowns", false);
                                (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                            }
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (length !== $undefined) {
                    if (reader.pos !== end)
                        throw $RangeError("index out of range");
                    reader.len = length;
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                if (!$Object.hasOwnProperty.call(message, "id"))
                    throw $util.ProtocolError("missing required 'id'", { instance: message });
                if (!$Object.hasOwnProperty.call(message, "author"))
                    throw $util.ProtocolError("missing required 'author'", { instance: message });
                if (!$Object.hasOwnProperty.call(message, "action"))
                    throw $util.ProtocolError("missing required 'action'", { instance: message });
                return message;
            };

            /**
             * Action enum.
             * @name SessionProtos.DataMessage.Reaction.Action
             * @enum {number}
             * @property {number} REACT=0 REACT value
             * @property {number} REMOVE=1 REMOVE value
             */
            Reaction.Action = (function() {
                const valuesById = $Object.create(null), values = $Object.create(valuesById);
                values[valuesById[0] = "REACT"] = 0;
                values[valuesById[1] = "REMOVE"] = 1;
                return values;
            })();

            return Reaction;
        })();

        DataMessage.OpenGroupInvitation = (function() {

            /**
             * Properties of an OpenGroupInvitation.
             * @typedef {Object} SessionProtos.DataMessage.OpenGroupInvitation.$Properties
             * @property {string} url OpenGroupInvitation url
             * @property {string} name OpenGroupInvitation name
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */

            /**
             * Properties of an OpenGroupInvitation.
             * @memberof SessionProtos.DataMessage
             * @interface IOpenGroupInvitation
             * @augments SessionProtos.DataMessage.OpenGroupInvitation.$Properties
             * @deprecated Use SessionProtos.DataMessage.OpenGroupInvitation.$Properties instead.
             */

            /**
             * Shape of an OpenGroupInvitation.
             * @typedef {SessionProtos.DataMessage.OpenGroupInvitation.$Properties} SessionProtos.DataMessage.OpenGroupInvitation.$Shape
             */

            /**
             * Constructs a new OpenGroupInvitation.
             * @memberof SessionProtos.DataMessage
             * @classdesc Represents an OpenGroupInvitation.
             * @constructor
             * @param {SessionProtos.DataMessage.OpenGroupInvitation.$Properties=} [properties] Properties to set
             * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
             */
            const OpenGroupInvitation = function (properties) {
                if (properties)
                    for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                            this[keys[i]] = properties[keys[i]];
            };

            /**
             * OpenGroupInvitation url.
             * @member {string} url
             * @memberof SessionProtos.DataMessage.OpenGroupInvitation
             * @instance
             */
            OpenGroupInvitation.prototype.url = "";

            /**
             * OpenGroupInvitation name.
             * @member {string} name
             * @memberof SessionProtos.DataMessage.OpenGroupInvitation
             * @instance
             */
            OpenGroupInvitation.prototype.name = "";

            /**
             * Creates a new OpenGroupInvitation instance using the specified properties.
             * @function create
             * @memberof SessionProtos.DataMessage.OpenGroupInvitation
             * @static
             * @param {SessionProtos.DataMessage.OpenGroupInvitation.$Properties=} [properties] Properties to set
             * @returns {SessionProtos.DataMessage.OpenGroupInvitation} OpenGroupInvitation instance
             * @type {{
             *   (properties: SessionProtos.DataMessage.OpenGroupInvitation.$Shape): SessionProtos.DataMessage.OpenGroupInvitation & SessionProtos.DataMessage.OpenGroupInvitation.$Shape;
             *   (properties?: SessionProtos.DataMessage.OpenGroupInvitation.$Properties): SessionProtos.DataMessage.OpenGroupInvitation;
             * }}
             */
            OpenGroupInvitation.create = function(properties) {
                return new OpenGroupInvitation(properties);
            };

            /**
             * Encodes the specified OpenGroupInvitation message. Does not implicitly {@link SessionProtos.DataMessage.OpenGroupInvitation.verify|verify} messages.
             * @function encode
             * @memberof SessionProtos.DataMessage.OpenGroupInvitation
             * @static
             * @param {SessionProtos.DataMessage.OpenGroupInvitation.$Properties} message OpenGroupInvitation message or plain object to encode
             * @param {$protobuf.Writer} [writer] Writer to encode to
             * @returns {$protobuf.Writer} Writer
             */
            OpenGroupInvitation.encode = function (message, writer, _depth) {
                if (!writer)
                    writer = $Writer.create();
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $util.recursionLimit)
                    throw $Error("max depth exceeded");
                writer.uint32(/* id 1, wireType 2 =*/10).string(message.url);
                writer.uint32(/* id 3, wireType 2 =*/26).string(message.name);
                if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                    for (let i = 0; i < message.$unknowns.length; ++i)
                        writer.raw(message.$unknowns[i]);
                return writer;
            };

            /**
             * Decodes an OpenGroupInvitation message from the specified reader or buffer.
             * @function decode
             * @memberof SessionProtos.DataMessage.OpenGroupInvitation
             * @static
             * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
             * @param {number} [length] Message length if known beforehand
             * @returns {SessionProtos.DataMessage.OpenGroupInvitation & SessionProtos.DataMessage.OpenGroupInvitation.$Shape} OpenGroupInvitation
             * @throws {Error} If the payload is not a reader or valid buffer
             * @throws {$protobuf.util.ProtocolError} If required fields are missing
             */
            OpenGroupInvitation.decode = function (reader, length, _end, _depth, _target) {
                if (!(reader instanceof $Reader))
                    reader = $Reader.create(reader);
                if (_depth === $undefined)
                    _depth = 0;
                if (_depth > $Reader.recursionLimit)
                    throw $Error("max depth exceeded");
                let end, message;
                if (length === $undefined)
                    end = reader.len;
                else {
                    end = reader.pos + length;
                    if (end > reader.len)
                        throw $RangeError("index out of range");
                    length = reader.len;
                    reader.len = end;
                }
                message = _target || new $root.SessionProtos.DataMessage.OpenGroupInvitation();
                while (reader.pos < end) {
                    let start = reader.pos;
                    let tag = reader.tag();
                    if (tag === _end) {
                        _end = $undefined;
                        break;
                    }
                    let wireType = tag & 7;
                    switch (tag >>>= 3) {
                    case 1: {
                            if (wireType !== 2)
                                break;
                            message.url = reader.string();
                            continue;
                        }
                    case 3: {
                            if (wireType !== 2)
                                break;
                            message.name = reader.string();
                            continue;
                        }
                    }
                    reader.skipType(wireType, _depth, tag);
                    if (!reader.discardUnknown) {
                        $util.makeProp(message, "$unknowns", false);
                        (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                    }
                }
                if (length !== $undefined) {
                    if (reader.pos !== end)
                        throw $RangeError("index out of range");
                    reader.len = length;
                }
                if (_end !== $undefined)
                    throw $Error("missing end group");
                if (!$Object.hasOwnProperty.call(message, "url"))
                    throw $util.ProtocolError("missing required 'url'", { instance: message });
                if (!$Object.hasOwnProperty.call(message, "name"))
                    throw $util.ProtocolError("missing required 'name'", { instance: message });
                return message;
            };

            return OpenGroupInvitation;
        })();

        return DataMessage;
    })();

    SessionProtos.ReceiptMessage = (function() {

        /**
         * Properties of a ReceiptMessage.
         * @typedef {Object} SessionProtos.ReceiptMessage.$Properties
         * @property {SessionProtos.ReceiptMessage.Type} type ReceiptMessage type
         * @property {Array.<number>|null} [timestamp] ReceiptMessage timestamp
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a ReceiptMessage.
         * @memberof SessionProtos
         * @interface IReceiptMessage
         * @augments SessionProtos.ReceiptMessage.$Properties
         * @deprecated Use SessionProtos.ReceiptMessage.$Properties instead.
         */

        /**
         * Shape of a ReceiptMessage.
         * @typedef {SessionProtos.ReceiptMessage.$Properties} SessionProtos.ReceiptMessage.$Shape
         */

        /**
         * Constructs a new ReceiptMessage.
         * @memberof SessionProtos
         * @classdesc Represents a ReceiptMessage.
         * @constructor
         * @param {SessionProtos.ReceiptMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const ReceiptMessage = function (properties) {
            this.timestamp = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * ReceiptMessage type.
         * @member {SessionProtos.ReceiptMessage.Type} type
         * @memberof SessionProtos.ReceiptMessage
         * @instance
         */
        ReceiptMessage.prototype.type = 0;

        /**
         * ReceiptMessage timestamp.
         * @member {Array.<number>} timestamp
         * @memberof SessionProtos.ReceiptMessage
         * @instance
         */
        ReceiptMessage.prototype.timestamp = $util.emptyArray;

        /**
         * Creates a new ReceiptMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.ReceiptMessage
         * @static
         * @param {SessionProtos.ReceiptMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.ReceiptMessage} ReceiptMessage instance
         * @type {{
         *   (properties: SessionProtos.ReceiptMessage.$Shape): SessionProtos.ReceiptMessage & SessionProtos.ReceiptMessage.$Shape;
         *   (properties?: SessionProtos.ReceiptMessage.$Properties): SessionProtos.ReceiptMessage;
         * }}
         */
        ReceiptMessage.create = function(properties) {
            return new ReceiptMessage(properties);
        };

        /**
         * Encodes the specified ReceiptMessage message. Does not implicitly {@link SessionProtos.ReceiptMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.ReceiptMessage
         * @static
         * @param {SessionProtos.ReceiptMessage.$Properties} message ReceiptMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        ReceiptMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.timestamp != null && message.timestamp.length)
                for (let i = 0; i < message.timestamp.length; ++i)
                    writer.uint32(/* id 2, wireType 0 =*/16).uint64(message.timestamp[i]);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a ReceiptMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.ReceiptMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.ReceiptMessage & SessionProtos.ReceiptMessage.$Shape} ReceiptMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        ReceiptMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.ReceiptMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.ReceiptMessage.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType === 2) {
                            if (!(message.timestamp && message.timestamp.length))
                                message.timestamp = [];
                            reader.uint64s(message.timestamp);
                            continue;
                        }
                        if (wireType !== 0)
                            break;
                        if (!(message.timestamp && message.timestamp.length))
                            message.timestamp = [];
                        message.timestamp.push(reader.uint64());
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "type"))
                throw $util.ProtocolError("missing required 'type'", { instance: message });
            return message;
        };

        /**
         * Type enum.
         * @name SessionProtos.ReceiptMessage.Type
         * @enum {number}
         * @property {number} DELIVERY=0 DELIVERY value
         * @property {number} READ=1 READ value
         */
        ReceiptMessage.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[0] = "DELIVERY"] = 0;
            values[valuesById[1] = "READ"] = 1;
            return values;
        })();

        return ReceiptMessage;
    })();

    SessionProtos.AttachmentPointer = (function() {

        /**
         * Properties of an AttachmentPointer.
         * @typedef {Object} SessionProtos.AttachmentPointer.$Properties
         * @property {number} id AttachmentPointer id
         * @property {string|null} [contentType] AttachmentPointer contentType
         * @property {Uint8Array|null} [key] AttachmentPointer key
         * @property {number|null} [size] AttachmentPointer size
         * @property {Uint8Array|null} [thumbnail] AttachmentPointer thumbnail
         * @property {Uint8Array|null} [digest] AttachmentPointer digest
         * @property {string|null} [fileName] AttachmentPointer fileName
         * @property {number|null} [flags] AttachmentPointer flags
         * @property {number|null} [width] AttachmentPointer width
         * @property {number|null} [height] AttachmentPointer height
         * @property {string|null} [caption] AttachmentPointer caption
         * @property {string|null} [url] AttachmentPointer url
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of an AttachmentPointer.
         * @memberof SessionProtos
         * @interface IAttachmentPointer
         * @augments SessionProtos.AttachmentPointer.$Properties
         * @deprecated Use SessionProtos.AttachmentPointer.$Properties instead.
         */

        /**
         * Shape of an AttachmentPointer.
         * @typedef {SessionProtos.AttachmentPointer.$Properties} SessionProtos.AttachmentPointer.$Shape
         */

        /**
         * Constructs a new AttachmentPointer.
         * @memberof SessionProtos
         * @classdesc Represents an AttachmentPointer.
         * @constructor
         * @param {SessionProtos.AttachmentPointer.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const AttachmentPointer = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * AttachmentPointer id.
         * @member {number} id
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.id = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * AttachmentPointer contentType.
         * @member {string} contentType
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.contentType = "";

        /**
         * AttachmentPointer key.
         * @member {Uint8Array} key
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.key = $util.newBuffer([]);

        /**
         * AttachmentPointer size.
         * @member {number} size
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.size = 0;

        /**
         * AttachmentPointer thumbnail.
         * @member {Uint8Array} thumbnail
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.thumbnail = $util.newBuffer([]);

        /**
         * AttachmentPointer digest.
         * @member {Uint8Array} digest
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.digest = $util.newBuffer([]);

        /**
         * AttachmentPointer fileName.
         * @member {string} fileName
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.fileName = "";

        /**
         * AttachmentPointer flags.
         * @member {number} flags
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.flags = 0;

        /**
         * AttachmentPointer width.
         * @member {number} width
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.width = 0;

        /**
         * AttachmentPointer height.
         * @member {number} height
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.height = 0;

        /**
         * AttachmentPointer caption.
         * @member {string} caption
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.caption = "";

        /**
         * AttachmentPointer url.
         * @member {string} url
         * @memberof SessionProtos.AttachmentPointer
         * @instance
         */
        AttachmentPointer.prototype.url = "";

        /**
         * Creates a new AttachmentPointer instance using the specified properties.
         * @function create
         * @memberof SessionProtos.AttachmentPointer
         * @static
         * @param {SessionProtos.AttachmentPointer.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.AttachmentPointer} AttachmentPointer instance
         * @type {{
         *   (properties: SessionProtos.AttachmentPointer.$Shape): SessionProtos.AttachmentPointer & SessionProtos.AttachmentPointer.$Shape;
         *   (properties?: SessionProtos.AttachmentPointer.$Properties): SessionProtos.AttachmentPointer;
         * }}
         */
        AttachmentPointer.create = function(properties) {
            return new AttachmentPointer(properties);
        };

        /**
         * Encodes the specified AttachmentPointer message. Does not implicitly {@link SessionProtos.AttachmentPointer.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.AttachmentPointer
         * @static
         * @param {SessionProtos.AttachmentPointer.$Properties} message AttachmentPointer message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        AttachmentPointer.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 1 =*/9).fixed64(message.id);
            if (message.contentType != null && $Object.hasOwnProperty.call(message, "contentType"))
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.contentType);
            if (message.key != null && $Object.hasOwnProperty.call(message, "key"))
                writer.uint32(/* id 3, wireType 2 =*/26).bytes(message.key);
            if (message.size != null && $Object.hasOwnProperty.call(message, "size"))
                writer.uint32(/* id 4, wireType 0 =*/32).uint32(message.size);
            if (message.thumbnail != null && $Object.hasOwnProperty.call(message, "thumbnail"))
                writer.uint32(/* id 5, wireType 2 =*/42).bytes(message.thumbnail);
            if (message.digest != null && $Object.hasOwnProperty.call(message, "digest"))
                writer.uint32(/* id 6, wireType 2 =*/50).bytes(message.digest);
            if (message.fileName != null && $Object.hasOwnProperty.call(message, "fileName"))
                writer.uint32(/* id 7, wireType 2 =*/58).string(message.fileName);
            if (message.flags != null && $Object.hasOwnProperty.call(message, "flags"))
                writer.uint32(/* id 8, wireType 0 =*/64).uint32(message.flags);
            if (message.width != null && $Object.hasOwnProperty.call(message, "width"))
                writer.uint32(/* id 9, wireType 0 =*/72).uint32(message.width);
            if (message.height != null && $Object.hasOwnProperty.call(message, "height"))
                writer.uint32(/* id 10, wireType 0 =*/80).uint32(message.height);
            if (message.caption != null && $Object.hasOwnProperty.call(message, "caption"))
                writer.uint32(/* id 11, wireType 2 =*/90).string(message.caption);
            if (message.url != null && $Object.hasOwnProperty.call(message, "url"))
                writer.uint32(/* id 101, wireType 2 =*/810).string(message.url);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes an AttachmentPointer message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.AttachmentPointer
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.AttachmentPointer & SessionProtos.AttachmentPointer.$Shape} AttachmentPointer
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        AttachmentPointer.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.AttachmentPointer();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 1)
                            break;
                        message.id = reader.fixed64();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.contentType = reader.string();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.key = reader.bytes();
                        continue;
                    }
                case 4: {
                        if (wireType !== 0)
                            break;
                        message.size = reader.uint32();
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        message.thumbnail = reader.bytes();
                        continue;
                    }
                case 6: {
                        if (wireType !== 2)
                            break;
                        message.digest = reader.bytes();
                        continue;
                    }
                case 7: {
                        if (wireType !== 2)
                            break;
                        message.fileName = reader.string();
                        continue;
                    }
                case 8: {
                        if (wireType !== 0)
                            break;
                        message.flags = reader.uint32();
                        continue;
                    }
                case 9: {
                        if (wireType !== 0)
                            break;
                        message.width = reader.uint32();
                        continue;
                    }
                case 10: {
                        if (wireType !== 0)
                            break;
                        message.height = reader.uint32();
                        continue;
                    }
                case 11: {
                        if (wireType !== 2)
                            break;
                        message.caption = reader.string();
                        continue;
                    }
                case 101: {
                        if (wireType !== 2)
                            break;
                        message.url = reader.string();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "id"))
                throw $util.ProtocolError("missing required 'id'", { instance: message });
            return message;
        };

        /**
         * Flags enum.
         * @name SessionProtos.AttachmentPointer.Flags
         * @enum {number}
         * @property {number} VOICE_MESSAGE=1 VOICE_MESSAGE value
         */
        AttachmentPointer.Flags = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[1] = "VOICE_MESSAGE"] = 1;
            return values;
        })();

        return AttachmentPointer;
    })();

    SessionProtos.SharedConfigMessage = (function() {

        /**
         * Properties of a SharedConfigMessage.
         * @typedef {Object} SessionProtos.SharedConfigMessage.$Properties
         * @property {SessionProtos.SharedConfigMessage.Kind} kind SharedConfigMessage kind
         * @property {number} seqno SharedConfigMessage seqno
         * @property {Uint8Array} data SharedConfigMessage data
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a SharedConfigMessage.
         * @memberof SessionProtos
         * @interface ISharedConfigMessage
         * @augments SessionProtos.SharedConfigMessage.$Properties
         * @deprecated Use SessionProtos.SharedConfigMessage.$Properties instead.
         */

        /**
         * Shape of a SharedConfigMessage.
         * @typedef {SessionProtos.SharedConfigMessage.$Properties} SessionProtos.SharedConfigMessage.$Shape
         */

        /**
         * Constructs a new SharedConfigMessage.
         * @memberof SessionProtos
         * @classdesc Represents a SharedConfigMessage.
         * @constructor
         * @param {SessionProtos.SharedConfigMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const SharedConfigMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * SharedConfigMessage kind.
         * @member {SessionProtos.SharedConfigMessage.Kind} kind
         * @memberof SessionProtos.SharedConfigMessage
         * @instance
         */
        SharedConfigMessage.prototype.kind = 1;

        /**
         * SharedConfigMessage seqno.
         * @member {number} seqno
         * @memberof SessionProtos.SharedConfigMessage
         * @instance
         */
        SharedConfigMessage.prototype.seqno = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

        /**
         * SharedConfigMessage data.
         * @member {Uint8Array} data
         * @memberof SessionProtos.SharedConfigMessage
         * @instance
         */
        SharedConfigMessage.prototype.data = $util.newBuffer([]);

        /**
         * Creates a new SharedConfigMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.SharedConfigMessage
         * @static
         * @param {SessionProtos.SharedConfigMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.SharedConfigMessage} SharedConfigMessage instance
         * @type {{
         *   (properties: SessionProtos.SharedConfigMessage.$Shape): SessionProtos.SharedConfigMessage & SessionProtos.SharedConfigMessage.$Shape;
         *   (properties?: SessionProtos.SharedConfigMessage.$Properties): SessionProtos.SharedConfigMessage;
         * }}
         */
        SharedConfigMessage.create = function(properties) {
            return new SharedConfigMessage(properties);
        };

        /**
         * Encodes the specified SharedConfigMessage message. Does not implicitly {@link SessionProtos.SharedConfigMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.SharedConfigMessage
         * @static
         * @param {SessionProtos.SharedConfigMessage.$Properties} message SharedConfigMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        SharedConfigMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.kind);
            writer.uint32(/* id 2, wireType 0 =*/16).int64(message.seqno);
            writer.uint32(/* id 3, wireType 2 =*/26).bytes(message.data);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a SharedConfigMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.SharedConfigMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.SharedConfigMessage & SessionProtos.SharedConfigMessage.$Shape} SharedConfigMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        SharedConfigMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.SharedConfigMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.SharedConfigMessage.Kind[value] !== $undefined)
                            message.kind = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 0)
                            break;
                        message.seqno = reader.int64();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.data = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "kind"))
                throw $util.ProtocolError("missing required 'kind'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "seqno"))
                throw $util.ProtocolError("missing required 'seqno'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "data"))
                throw $util.ProtocolError("missing required 'data'", { instance: message });
            return message;
        };

        /**
         * Kind enum.
         * @name SessionProtos.SharedConfigMessage.Kind
         * @enum {number}
         * @property {number} USER_PROFILE=1 USER_PROFILE value
         * @property {number} CONTACTS=2 CONTACTS value
         * @property {number} CONVO_INFO_VOLATILE=3 CONVO_INFO_VOLATILE value
         * @property {number} USER_GROUPS=4 USER_GROUPS value
         */
        SharedConfigMessage.Kind = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[1] = "USER_PROFILE"] = 1;
            values[valuesById[2] = "CONTACTS"] = 2;
            values[valuesById[3] = "CONVO_INFO_VOLATILE"] = 3;
            values[valuesById[4] = "USER_GROUPS"] = 4;
            return values;
        })();

        return SharedConfigMessage;
    })();

    SessionProtos.GroupUpdateMessage = (function() {

        /**
         * Properties of a GroupUpdateMessage.
         * @typedef {Object} SessionProtos.GroupUpdateMessage.$Properties
         * @property {SessionProtos.GroupUpdateInviteMessage.$Properties|null} [inviteMessage] GroupUpdateMessage inviteMessage
         * @property {SessionProtos.GroupUpdateInfoChangeMessage.$Properties|null} [infoChangeMessage] GroupUpdateMessage infoChangeMessage
         * @property {SessionProtos.GroupUpdateMemberChangeMessage.$Properties|null} [memberChangeMessage] GroupUpdateMessage memberChangeMessage
         * @property {SessionProtos.GroupUpdatePromoteMessage.$Properties|null} [promoteMessage] GroupUpdateMessage promoteMessage
         * @property {SessionProtos.GroupUpdateMemberLeftMessage.$Properties|null} [memberLeftMessage] GroupUpdateMessage memberLeftMessage
         * @property {SessionProtos.GroupUpdateInviteResponseMessage.$Properties|null} [inviteResponse] GroupUpdateMessage inviteResponse
         * @property {SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties|null} [deleteMemberContent] GroupUpdateMessage deleteMemberContent
         * @property {SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties|null} [memberLeftNotificationMessage] GroupUpdateMessage memberLeftNotificationMessage
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateMessage
         * @augments SessionProtos.GroupUpdateMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateMessage.
         * @typedef {SessionProtos.GroupUpdateMessage.$Properties} SessionProtos.GroupUpdateMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdateMessage inviteMessage.
         * @member {SessionProtos.GroupUpdateInviteMessage.$Properties|null|undefined} inviteMessage
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.inviteMessage = null;

        /**
         * GroupUpdateMessage infoChangeMessage.
         * @member {SessionProtos.GroupUpdateInfoChangeMessage.$Properties|null|undefined} infoChangeMessage
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.infoChangeMessage = null;

        /**
         * GroupUpdateMessage memberChangeMessage.
         * @member {SessionProtos.GroupUpdateMemberChangeMessage.$Properties|null|undefined} memberChangeMessage
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.memberChangeMessage = null;

        /**
         * GroupUpdateMessage promoteMessage.
         * @member {SessionProtos.GroupUpdatePromoteMessage.$Properties|null|undefined} promoteMessage
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.promoteMessage = null;

        /**
         * GroupUpdateMessage memberLeftMessage.
         * @member {SessionProtos.GroupUpdateMemberLeftMessage.$Properties|null|undefined} memberLeftMessage
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.memberLeftMessage = null;

        /**
         * GroupUpdateMessage inviteResponse.
         * @member {SessionProtos.GroupUpdateInviteResponseMessage.$Properties|null|undefined} inviteResponse
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.inviteResponse = null;

        /**
         * GroupUpdateMessage deleteMemberContent.
         * @member {SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties|null|undefined} deleteMemberContent
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.deleteMemberContent = null;

        /**
         * GroupUpdateMessage memberLeftNotificationMessage.
         * @member {SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties|null|undefined} memberLeftNotificationMessage
         * @memberof SessionProtos.GroupUpdateMessage
         * @instance
         */
        GroupUpdateMessage.prototype.memberLeftNotificationMessage = null;

        /**
         * Creates a new GroupUpdateMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateMessage
         * @static
         * @param {SessionProtos.GroupUpdateMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateMessage} GroupUpdateMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateMessage.$Shape): SessionProtos.GroupUpdateMessage & SessionProtos.GroupUpdateMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateMessage.$Properties): SessionProtos.GroupUpdateMessage;
         * }}
         */
        GroupUpdateMessage.create = function(properties) {
            return new GroupUpdateMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateMessage
         * @static
         * @param {SessionProtos.GroupUpdateMessage.$Properties} message GroupUpdateMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.inviteMessage != null && $Object.hasOwnProperty.call(message, "inviteMessage"))
                $root.SessionProtos.GroupUpdateInviteMessage.encode(message.inviteMessage, writer.uint32(/* id 1, wireType 2 =*/10).fork(), _depth + 1).ldelim();
            if (message.infoChangeMessage != null && $Object.hasOwnProperty.call(message, "infoChangeMessage"))
                $root.SessionProtos.GroupUpdateInfoChangeMessage.encode(message.infoChangeMessage, writer.uint32(/* id 2, wireType 2 =*/18).fork(), _depth + 1).ldelim();
            if (message.memberChangeMessage != null && $Object.hasOwnProperty.call(message, "memberChangeMessage"))
                $root.SessionProtos.GroupUpdateMemberChangeMessage.encode(message.memberChangeMessage, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
            if (message.promoteMessage != null && $Object.hasOwnProperty.call(message, "promoteMessage"))
                $root.SessionProtos.GroupUpdatePromoteMessage.encode(message.promoteMessage, writer.uint32(/* id 4, wireType 2 =*/34).fork(), _depth + 1).ldelim();
            if (message.memberLeftMessage != null && $Object.hasOwnProperty.call(message, "memberLeftMessage"))
                $root.SessionProtos.GroupUpdateMemberLeftMessage.encode(message.memberLeftMessage, writer.uint32(/* id 5, wireType 2 =*/42).fork(), _depth + 1).ldelim();
            if (message.inviteResponse != null && $Object.hasOwnProperty.call(message, "inviteResponse"))
                $root.SessionProtos.GroupUpdateInviteResponseMessage.encode(message.inviteResponse, writer.uint32(/* id 6, wireType 2 =*/50).fork(), _depth + 1).ldelim();
            if (message.deleteMemberContent != null && $Object.hasOwnProperty.call(message, "deleteMemberContent"))
                $root.SessionProtos.GroupUpdateDeleteMemberContentMessage.encode(message.deleteMemberContent, writer.uint32(/* id 7, wireType 2 =*/58).fork(), _depth + 1).ldelim();
            if (message.memberLeftNotificationMessage != null && $Object.hasOwnProperty.call(message, "memberLeftNotificationMessage"))
                $root.SessionProtos.GroupUpdateMemberLeftNotificationMessage.encode(message.memberLeftNotificationMessage, writer.uint32(/* id 8, wireType 2 =*/66).fork(), _depth + 1).ldelim();
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMessage & SessionProtos.GroupUpdateMessage.$Shape} GroupUpdateMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.inviteMessage = $root.SessionProtos.GroupUpdateInviteMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.inviteMessage);
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.infoChangeMessage = $root.SessionProtos.GroupUpdateInfoChangeMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.infoChangeMessage);
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.memberChangeMessage = $root.SessionProtos.GroupUpdateMemberChangeMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.memberChangeMessage);
                        continue;
                    }
                case 4: {
                        if (wireType !== 2)
                            break;
                        message.promoteMessage = $root.SessionProtos.GroupUpdatePromoteMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.promoteMessage);
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        message.memberLeftMessage = $root.SessionProtos.GroupUpdateMemberLeftMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.memberLeftMessage);
                        continue;
                    }
                case 6: {
                        if (wireType !== 2)
                            break;
                        message.inviteResponse = $root.SessionProtos.GroupUpdateInviteResponseMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.inviteResponse);
                        continue;
                    }
                case 7: {
                        if (wireType !== 2)
                            break;
                        message.deleteMemberContent = $root.SessionProtos.GroupUpdateDeleteMemberContentMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.deleteMemberContent);
                        continue;
                    }
                case 8: {
                        if (wireType !== 2)
                            break;
                        message.memberLeftNotificationMessage = $root.SessionProtos.GroupUpdateMemberLeftNotificationMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.memberLeftNotificationMessage);
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return GroupUpdateMessage;
    })();

    SessionProtos.GroupUpdateInviteMessage = (function() {

        /**
         * Properties of a GroupUpdateInviteMessage.
         * @typedef {Object} SessionProtos.GroupUpdateInviteMessage.$Properties
         * @property {string} groupSessionId GroupUpdateInviteMessage groupSessionId
         * @property {string} name GroupUpdateInviteMessage name
         * @property {Uint8Array} memberAuthData GroupUpdateInviteMessage memberAuthData
         * @property {Uint8Array} adminSignature GroupUpdateInviteMessage adminSignature
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateInviteMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateInviteMessage
         * @augments SessionProtos.GroupUpdateInviteMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateInviteMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateInviteMessage.
         * @typedef {SessionProtos.GroupUpdateInviteMessage.$Properties} SessionProtos.GroupUpdateInviteMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateInviteMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateInviteMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateInviteMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateInviteMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdateInviteMessage groupSessionId.
         * @member {string} groupSessionId
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @instance
         */
        GroupUpdateInviteMessage.prototype.groupSessionId = "";

        /**
         * GroupUpdateInviteMessage name.
         * @member {string} name
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @instance
         */
        GroupUpdateInviteMessage.prototype.name = "";

        /**
         * GroupUpdateInviteMessage memberAuthData.
         * @member {Uint8Array} memberAuthData
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @instance
         */
        GroupUpdateInviteMessage.prototype.memberAuthData = $util.newBuffer([]);

        /**
         * GroupUpdateInviteMessage adminSignature.
         * @member {Uint8Array} adminSignature
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @instance
         */
        GroupUpdateInviteMessage.prototype.adminSignature = $util.newBuffer([]);

        /**
         * Creates a new GroupUpdateInviteMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @static
         * @param {SessionProtos.GroupUpdateInviteMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateInviteMessage} GroupUpdateInviteMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateInviteMessage.$Shape): SessionProtos.GroupUpdateInviteMessage & SessionProtos.GroupUpdateInviteMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateInviteMessage.$Properties): SessionProtos.GroupUpdateInviteMessage;
         * }}
         */
        GroupUpdateInviteMessage.create = function(properties) {
            return new GroupUpdateInviteMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateInviteMessage message. Does not implicitly {@link SessionProtos.GroupUpdateInviteMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @static
         * @param {SessionProtos.GroupUpdateInviteMessage.$Properties} message GroupUpdateInviteMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateInviteMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 2 =*/10).string(message.groupSessionId);
            writer.uint32(/* id 2, wireType 2 =*/18).string(message.name);
            writer.uint32(/* id 3, wireType 2 =*/26).bytes(message.memberAuthData);
            writer.uint32(/* id 4, wireType 2 =*/34).bytes(message.adminSignature);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateInviteMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateInviteMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateInviteMessage & SessionProtos.GroupUpdateInviteMessage.$Shape} GroupUpdateInviteMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateInviteMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateInviteMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.groupSessionId = reader.string();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.name = reader.string();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.memberAuthData = reader.bytes();
                        continue;
                    }
                case 4: {
                        if (wireType !== 2)
                            break;
                        message.adminSignature = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "groupSessionId"))
                throw $util.ProtocolError("missing required 'groupSessionId'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "name"))
                throw $util.ProtocolError("missing required 'name'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "memberAuthData"))
                throw $util.ProtocolError("missing required 'memberAuthData'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "adminSignature"))
                throw $util.ProtocolError("missing required 'adminSignature'", { instance: message });
            return message;
        };

        return GroupUpdateInviteMessage;
    })();

    SessionProtos.GroupUpdatePromoteMessage = (function() {

        /**
         * Properties of a GroupUpdatePromoteMessage.
         * @typedef {Object} SessionProtos.GroupUpdatePromoteMessage.$Properties
         * @property {Uint8Array} groupIdentitySeed GroupUpdatePromoteMessage groupIdentitySeed
         * @property {string} name GroupUpdatePromoteMessage name
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdatePromoteMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdatePromoteMessage
         * @augments SessionProtos.GroupUpdatePromoteMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdatePromoteMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdatePromoteMessage.
         * @typedef {SessionProtos.GroupUpdatePromoteMessage.$Properties} SessionProtos.GroupUpdatePromoteMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdatePromoteMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdatePromoteMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdatePromoteMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdatePromoteMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdatePromoteMessage groupIdentitySeed.
         * @member {Uint8Array} groupIdentitySeed
         * @memberof SessionProtos.GroupUpdatePromoteMessage
         * @instance
         */
        GroupUpdatePromoteMessage.prototype.groupIdentitySeed = $util.newBuffer([]);

        /**
         * GroupUpdatePromoteMessage name.
         * @member {string} name
         * @memberof SessionProtos.GroupUpdatePromoteMessage
         * @instance
         */
        GroupUpdatePromoteMessage.prototype.name = "";

        /**
         * Creates a new GroupUpdatePromoteMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdatePromoteMessage
         * @static
         * @param {SessionProtos.GroupUpdatePromoteMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdatePromoteMessage} GroupUpdatePromoteMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdatePromoteMessage.$Shape): SessionProtos.GroupUpdatePromoteMessage & SessionProtos.GroupUpdatePromoteMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdatePromoteMessage.$Properties): SessionProtos.GroupUpdatePromoteMessage;
         * }}
         */
        GroupUpdatePromoteMessage.create = function(properties) {
            return new GroupUpdatePromoteMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdatePromoteMessage message. Does not implicitly {@link SessionProtos.GroupUpdatePromoteMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdatePromoteMessage
         * @static
         * @param {SessionProtos.GroupUpdatePromoteMessage.$Properties} message GroupUpdatePromoteMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdatePromoteMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 2 =*/10).bytes(message.groupIdentitySeed);
            writer.uint32(/* id 2, wireType 2 =*/18).string(message.name);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdatePromoteMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdatePromoteMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdatePromoteMessage & SessionProtos.GroupUpdatePromoteMessage.$Shape} GroupUpdatePromoteMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdatePromoteMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdatePromoteMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.groupIdentitySeed = reader.bytes();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.name = reader.string();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "groupIdentitySeed"))
                throw $util.ProtocolError("missing required 'groupIdentitySeed'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "name"))
                throw $util.ProtocolError("missing required 'name'", { instance: message });
            return message;
        };

        return GroupUpdatePromoteMessage;
    })();

    SessionProtos.GroupUpdateInfoChangeMessage = (function() {

        /**
         * Properties of a GroupUpdateInfoChangeMessage.
         * @typedef {Object} SessionProtos.GroupUpdateInfoChangeMessage.$Properties
         * @property {SessionProtos.GroupUpdateInfoChangeMessage.Type} type GroupUpdateInfoChangeMessage type
         * @property {string|null} [updatedName] GroupUpdateInfoChangeMessage updatedName
         * @property {number|null} [updatedExpiration] GroupUpdateInfoChangeMessage updatedExpiration
         * @property {Uint8Array} adminSignature GroupUpdateInfoChangeMessage adminSignature
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateInfoChangeMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateInfoChangeMessage
         * @augments SessionProtos.GroupUpdateInfoChangeMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateInfoChangeMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateInfoChangeMessage.
         * @typedef {SessionProtos.GroupUpdateInfoChangeMessage.$Properties} SessionProtos.GroupUpdateInfoChangeMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateInfoChangeMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateInfoChangeMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateInfoChangeMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateInfoChangeMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdateInfoChangeMessage type.
         * @member {SessionProtos.GroupUpdateInfoChangeMessage.Type} type
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @instance
         */
        GroupUpdateInfoChangeMessage.prototype.type = 1;

        /**
         * GroupUpdateInfoChangeMessage updatedName.
         * @member {string} updatedName
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @instance
         */
        GroupUpdateInfoChangeMessage.prototype.updatedName = "";

        /**
         * GroupUpdateInfoChangeMessage updatedExpiration.
         * @member {number} updatedExpiration
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @instance
         */
        GroupUpdateInfoChangeMessage.prototype.updatedExpiration = 0;

        /**
         * GroupUpdateInfoChangeMessage adminSignature.
         * @member {Uint8Array} adminSignature
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @instance
         */
        GroupUpdateInfoChangeMessage.prototype.adminSignature = $util.newBuffer([]);

        /**
         * Creates a new GroupUpdateInfoChangeMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @static
         * @param {SessionProtos.GroupUpdateInfoChangeMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateInfoChangeMessage} GroupUpdateInfoChangeMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateInfoChangeMessage.$Shape): SessionProtos.GroupUpdateInfoChangeMessage & SessionProtos.GroupUpdateInfoChangeMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateInfoChangeMessage.$Properties): SessionProtos.GroupUpdateInfoChangeMessage;
         * }}
         */
        GroupUpdateInfoChangeMessage.create = function(properties) {
            return new GroupUpdateInfoChangeMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateInfoChangeMessage message. Does not implicitly {@link SessionProtos.GroupUpdateInfoChangeMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @static
         * @param {SessionProtos.GroupUpdateInfoChangeMessage.$Properties} message GroupUpdateInfoChangeMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateInfoChangeMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.updatedName != null && $Object.hasOwnProperty.call(message, "updatedName"))
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.updatedName);
            if (message.updatedExpiration != null && $Object.hasOwnProperty.call(message, "updatedExpiration"))
                writer.uint32(/* id 3, wireType 0 =*/24).uint32(message.updatedExpiration);
            writer.uint32(/* id 4, wireType 2 =*/34).bytes(message.adminSignature);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateInfoChangeMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateInfoChangeMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateInfoChangeMessage & SessionProtos.GroupUpdateInfoChangeMessage.$Shape} GroupUpdateInfoChangeMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateInfoChangeMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateInfoChangeMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.GroupUpdateInfoChangeMessage.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.updatedName = reader.string();
                        continue;
                    }
                case 3: {
                        if (wireType !== 0)
                            break;
                        message.updatedExpiration = reader.uint32();
                        continue;
                    }
                case 4: {
                        if (wireType !== 2)
                            break;
                        message.adminSignature = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "type"))
                throw $util.ProtocolError("missing required 'type'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "adminSignature"))
                throw $util.ProtocolError("missing required 'adminSignature'", { instance: message });
            return message;
        };

        /**
         * Type enum.
         * @name SessionProtos.GroupUpdateInfoChangeMessage.Type
         * @enum {number}
         * @property {number} NAME=1 NAME value
         * @property {number} AVATAR=2 AVATAR value
         * @property {number} DISAPPEARING_MESSAGES=3 DISAPPEARING_MESSAGES value
         */
        GroupUpdateInfoChangeMessage.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[1] = "NAME"] = 1;
            values[valuesById[2] = "AVATAR"] = 2;
            values[valuesById[3] = "DISAPPEARING_MESSAGES"] = 3;
            return values;
        })();

        return GroupUpdateInfoChangeMessage;
    })();

    SessionProtos.GroupUpdateMemberChangeMessage = (function() {

        /**
         * Properties of a GroupUpdateMemberChangeMessage.
         * @typedef {Object} SessionProtos.GroupUpdateMemberChangeMessage.$Properties
         * @property {SessionProtos.GroupUpdateMemberChangeMessage.Type} type GroupUpdateMemberChangeMessage type
         * @property {Array.<string>|null} [memberSessionIds] GroupUpdateMemberChangeMessage memberSessionIds
         * @property {boolean|null} [historyShared] GroupUpdateMemberChangeMessage historyShared
         * @property {Uint8Array} adminSignature GroupUpdateMemberChangeMessage adminSignature
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateMemberChangeMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateMemberChangeMessage
         * @augments SessionProtos.GroupUpdateMemberChangeMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateMemberChangeMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateMemberChangeMessage.
         * @typedef {SessionProtos.GroupUpdateMemberChangeMessage.$Properties} SessionProtos.GroupUpdateMemberChangeMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateMemberChangeMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateMemberChangeMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateMemberChangeMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateMemberChangeMessage = function (properties) {
            this.memberSessionIds = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdateMemberChangeMessage type.
         * @member {SessionProtos.GroupUpdateMemberChangeMessage.Type} type
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @instance
         */
        GroupUpdateMemberChangeMessage.prototype.type = 1;

        /**
         * GroupUpdateMemberChangeMessage memberSessionIds.
         * @member {Array.<string>} memberSessionIds
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @instance
         */
        GroupUpdateMemberChangeMessage.prototype.memberSessionIds = $util.emptyArray;

        /**
         * GroupUpdateMemberChangeMessage historyShared.
         * @member {boolean} historyShared
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @instance
         */
        GroupUpdateMemberChangeMessage.prototype.historyShared = false;

        /**
         * GroupUpdateMemberChangeMessage adminSignature.
         * @member {Uint8Array} adminSignature
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @instance
         */
        GroupUpdateMemberChangeMessage.prototype.adminSignature = $util.newBuffer([]);

        /**
         * Creates a new GroupUpdateMemberChangeMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @static
         * @param {SessionProtos.GroupUpdateMemberChangeMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateMemberChangeMessage} GroupUpdateMemberChangeMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateMemberChangeMessage.$Shape): SessionProtos.GroupUpdateMemberChangeMessage & SessionProtos.GroupUpdateMemberChangeMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateMemberChangeMessage.$Properties): SessionProtos.GroupUpdateMemberChangeMessage;
         * }}
         */
        GroupUpdateMemberChangeMessage.create = function(properties) {
            return new GroupUpdateMemberChangeMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateMemberChangeMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMemberChangeMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @static
         * @param {SessionProtos.GroupUpdateMemberChangeMessage.$Properties} message GroupUpdateMemberChangeMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateMemberChangeMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.memberSessionIds != null && message.memberSessionIds.length)
                for (let i = 0; i < message.memberSessionIds.length; ++i)
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.memberSessionIds[i]);
            if (message.historyShared != null && $Object.hasOwnProperty.call(message, "historyShared"))
                writer.uint32(/* id 3, wireType 0 =*/24).bool(message.historyShared);
            writer.uint32(/* id 4, wireType 2 =*/34).bytes(message.adminSignature);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateMemberChangeMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateMemberChangeMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMemberChangeMessage & SessionProtos.GroupUpdateMemberChangeMessage.$Shape} GroupUpdateMemberChangeMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateMemberChangeMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateMemberChangeMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.SessionProtos.GroupUpdateMemberChangeMessage.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        if (!(message.memberSessionIds && message.memberSessionIds.length))
                            message.memberSessionIds = [];
                        message.memberSessionIds.push(reader.string());
                        continue;
                    }
                case 3: {
                        if (wireType !== 0)
                            break;
                        message.historyShared = reader.bool();
                        continue;
                    }
                case 4: {
                        if (wireType !== 2)
                            break;
                        message.adminSignature = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "type"))
                throw $util.ProtocolError("missing required 'type'", { instance: message });
            if (!$Object.hasOwnProperty.call(message, "adminSignature"))
                throw $util.ProtocolError("missing required 'adminSignature'", { instance: message });
            return message;
        };

        /**
         * Type enum.
         * @name SessionProtos.GroupUpdateMemberChangeMessage.Type
         * @enum {number}
         * @property {number} ADDED=1 ADDED value
         * @property {number} REMOVED=2 REMOVED value
         * @property {number} PROMOTED=3 PROMOTED value
         */
        GroupUpdateMemberChangeMessage.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[1] = "ADDED"] = 1;
            values[valuesById[2] = "REMOVED"] = 2;
            values[valuesById[3] = "PROMOTED"] = 3;
            return values;
        })();

        return GroupUpdateMemberChangeMessage;
    })();

    SessionProtos.GroupUpdateMemberLeftMessage = (function() {

        /**
         * Properties of a GroupUpdateMemberLeftMessage.
         * @typedef {Object} SessionProtos.GroupUpdateMemberLeftMessage.$Properties
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateMemberLeftMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateMemberLeftMessage
         * @augments SessionProtos.GroupUpdateMemberLeftMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateMemberLeftMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateMemberLeftMessage.
         * @typedef {SessionProtos.GroupUpdateMemberLeftMessage.$Properties} SessionProtos.GroupUpdateMemberLeftMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateMemberLeftMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateMemberLeftMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateMemberLeftMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateMemberLeftMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * Creates a new GroupUpdateMemberLeftMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateMemberLeftMessage
         * @static
         * @param {SessionProtos.GroupUpdateMemberLeftMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateMemberLeftMessage} GroupUpdateMemberLeftMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateMemberLeftMessage.$Shape): SessionProtos.GroupUpdateMemberLeftMessage & SessionProtos.GroupUpdateMemberLeftMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateMemberLeftMessage.$Properties): SessionProtos.GroupUpdateMemberLeftMessage;
         * }}
         */
        GroupUpdateMemberLeftMessage.create = function(properties) {
            return new GroupUpdateMemberLeftMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateMemberLeftMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMemberLeftMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateMemberLeftMessage
         * @static
         * @param {SessionProtos.GroupUpdateMemberLeftMessage.$Properties} message GroupUpdateMemberLeftMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateMemberLeftMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateMemberLeftMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateMemberLeftMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMemberLeftMessage & SessionProtos.GroupUpdateMemberLeftMessage.$Shape} GroupUpdateMemberLeftMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateMemberLeftMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateMemberLeftMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                reader.skipType(tag & 7, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return GroupUpdateMemberLeftMessage;
    })();

    SessionProtos.GroupUpdateMemberLeftNotificationMessage = (function() {

        /**
         * Properties of a GroupUpdateMemberLeftNotificationMessage.
         * @typedef {Object} SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateMemberLeftNotificationMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateMemberLeftNotificationMessage
         * @augments SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateMemberLeftNotificationMessage.
         * @typedef {SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties} SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateMemberLeftNotificationMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateMemberLeftNotificationMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateMemberLeftNotificationMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * Creates a new GroupUpdateMemberLeftNotificationMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateMemberLeftNotificationMessage
         * @static
         * @param {SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateMemberLeftNotificationMessage} GroupUpdateMemberLeftNotificationMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape): SessionProtos.GroupUpdateMemberLeftNotificationMessage & SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties): SessionProtos.GroupUpdateMemberLeftNotificationMessage;
         * }}
         */
        GroupUpdateMemberLeftNotificationMessage.create = function(properties) {
            return new GroupUpdateMemberLeftNotificationMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateMemberLeftNotificationMessage message. Does not implicitly {@link SessionProtos.GroupUpdateMemberLeftNotificationMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateMemberLeftNotificationMessage
         * @static
         * @param {SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Properties} message GroupUpdateMemberLeftNotificationMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateMemberLeftNotificationMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateMemberLeftNotificationMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateMemberLeftNotificationMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateMemberLeftNotificationMessage & SessionProtos.GroupUpdateMemberLeftNotificationMessage.$Shape} GroupUpdateMemberLeftNotificationMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateMemberLeftNotificationMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateMemberLeftNotificationMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                reader.skipType(tag & 7, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return GroupUpdateMemberLeftNotificationMessage;
    })();

    SessionProtos.GroupUpdateInviteResponseMessage = (function() {

        /**
         * Properties of a GroupUpdateInviteResponseMessage.
         * @typedef {Object} SessionProtos.GroupUpdateInviteResponseMessage.$Properties
         * @property {boolean} isApproved GroupUpdateInviteResponseMessage isApproved
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateInviteResponseMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateInviteResponseMessage
         * @augments SessionProtos.GroupUpdateInviteResponseMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateInviteResponseMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateInviteResponseMessage.
         * @typedef {SessionProtos.GroupUpdateInviteResponseMessage.$Properties} SessionProtos.GroupUpdateInviteResponseMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateInviteResponseMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateInviteResponseMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateInviteResponseMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateInviteResponseMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdateInviteResponseMessage isApproved.
         * @member {boolean} isApproved
         * @memberof SessionProtos.GroupUpdateInviteResponseMessage
         * @instance
         */
        GroupUpdateInviteResponseMessage.prototype.isApproved = false;

        /**
         * Creates a new GroupUpdateInviteResponseMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateInviteResponseMessage
         * @static
         * @param {SessionProtos.GroupUpdateInviteResponseMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateInviteResponseMessage} GroupUpdateInviteResponseMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateInviteResponseMessage.$Shape): SessionProtos.GroupUpdateInviteResponseMessage & SessionProtos.GroupUpdateInviteResponseMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateInviteResponseMessage.$Properties): SessionProtos.GroupUpdateInviteResponseMessage;
         * }}
         */
        GroupUpdateInviteResponseMessage.create = function(properties) {
            return new GroupUpdateInviteResponseMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateInviteResponseMessage message. Does not implicitly {@link SessionProtos.GroupUpdateInviteResponseMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateInviteResponseMessage
         * @static
         * @param {SessionProtos.GroupUpdateInviteResponseMessage.$Properties} message GroupUpdateInviteResponseMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateInviteResponseMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            writer.uint32(/* id 1, wireType 0 =*/8).bool(message.isApproved);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateInviteResponseMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateInviteResponseMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateInviteResponseMessage & SessionProtos.GroupUpdateInviteResponseMessage.$Shape} GroupUpdateInviteResponseMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateInviteResponseMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateInviteResponseMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        message.isApproved = reader.bool();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            if (!$Object.hasOwnProperty.call(message, "isApproved"))
                throw $util.ProtocolError("missing required 'isApproved'", { instance: message });
            return message;
        };

        return GroupUpdateInviteResponseMessage;
    })();

    SessionProtos.GroupUpdateDeleteMemberContentMessage = (function() {

        /**
         * Properties of a GroupUpdateDeleteMemberContentMessage.
         * @typedef {Object} SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties
         * @property {Array.<string>|null} [memberSessionIds] GroupUpdateDeleteMemberContentMessage memberSessionIds
         * @property {Array.<string>|null} [messageHashes] GroupUpdateDeleteMemberContentMessage messageHashes
         * @property {Uint8Array|null} [adminSignature] GroupUpdateDeleteMemberContentMessage adminSignature
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a GroupUpdateDeleteMemberContentMessage.
         * @memberof SessionProtos
         * @interface IGroupUpdateDeleteMemberContentMessage
         * @augments SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties
         * @deprecated Use SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties instead.
         */

        /**
         * Shape of a GroupUpdateDeleteMemberContentMessage.
         * @typedef {SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties} SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape
         */

        /**
         * Constructs a new GroupUpdateDeleteMemberContentMessage.
         * @memberof SessionProtos
         * @classdesc Represents a GroupUpdateDeleteMemberContentMessage.
         * @constructor
         * @param {SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const GroupUpdateDeleteMemberContentMessage = function (properties) {
            this.memberSessionIds = [];
            this.messageHashes = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * GroupUpdateDeleteMemberContentMessage memberSessionIds.
         * @member {Array.<string>} memberSessionIds
         * @memberof SessionProtos.GroupUpdateDeleteMemberContentMessage
         * @instance
         */
        GroupUpdateDeleteMemberContentMessage.prototype.memberSessionIds = $util.emptyArray;

        /**
         * GroupUpdateDeleteMemberContentMessage messageHashes.
         * @member {Array.<string>} messageHashes
         * @memberof SessionProtos.GroupUpdateDeleteMemberContentMessage
         * @instance
         */
        GroupUpdateDeleteMemberContentMessage.prototype.messageHashes = $util.emptyArray;

        /**
         * GroupUpdateDeleteMemberContentMessage adminSignature.
         * @member {Uint8Array} adminSignature
         * @memberof SessionProtos.GroupUpdateDeleteMemberContentMessage
         * @instance
         */
        GroupUpdateDeleteMemberContentMessage.prototype.adminSignature = $util.newBuffer([]);

        /**
         * Creates a new GroupUpdateDeleteMemberContentMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.GroupUpdateDeleteMemberContentMessage
         * @static
         * @param {SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.GroupUpdateDeleteMemberContentMessage} GroupUpdateDeleteMemberContentMessage instance
         * @type {{
         *   (properties: SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape): SessionProtos.GroupUpdateDeleteMemberContentMessage & SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape;
         *   (properties?: SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties): SessionProtos.GroupUpdateDeleteMemberContentMessage;
         * }}
         */
        GroupUpdateDeleteMemberContentMessage.create = function(properties) {
            return new GroupUpdateDeleteMemberContentMessage(properties);
        };

        /**
         * Encodes the specified GroupUpdateDeleteMemberContentMessage message. Does not implicitly {@link SessionProtos.GroupUpdateDeleteMemberContentMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.GroupUpdateDeleteMemberContentMessage
         * @static
         * @param {SessionProtos.GroupUpdateDeleteMemberContentMessage.$Properties} message GroupUpdateDeleteMemberContentMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        GroupUpdateDeleteMemberContentMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.memberSessionIds != null && message.memberSessionIds.length)
                for (let i = 0; i < message.memberSessionIds.length; ++i)
                    writer.uint32(/* id 1, wireType 2 =*/10).string(message.memberSessionIds[i]);
            if (message.messageHashes != null && message.messageHashes.length)
                for (let i = 0; i < message.messageHashes.length; ++i)
                    writer.uint32(/* id 2, wireType 2 =*/18).string(message.messageHashes[i]);
            if (message.adminSignature != null && $Object.hasOwnProperty.call(message, "adminSignature"))
                writer.uint32(/* id 3, wireType 2 =*/26).bytes(message.adminSignature);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a GroupUpdateDeleteMemberContentMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.GroupUpdateDeleteMemberContentMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.GroupUpdateDeleteMemberContentMessage & SessionProtos.GroupUpdateDeleteMemberContentMessage.$Shape} GroupUpdateDeleteMemberContentMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        GroupUpdateDeleteMemberContentMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.GroupUpdateDeleteMemberContentMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        if (!(message.memberSessionIds && message.memberSessionIds.length))
                            message.memberSessionIds = [];
                        message.memberSessionIds.push(reader.string());
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        if (!(message.messageHashes && message.messageHashes.length))
                            message.messageHashes = [];
                        message.messageHashes.push(reader.string());
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.adminSignature = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return GroupUpdateDeleteMemberContentMessage;
    })();

    SessionProtos.ProProof = (function() {

        /**
         * Properties of a ProProof.
         * @typedef {Object} SessionProtos.ProProof.$Properties
         * @property {Uint8Array|null} [revocationTag] ProProof revocationTag
         * @property {Uint8Array|null} [rotatingPublicKey] ProProof rotatingPublicKey
         * @property {number|null} [expiryUnixTs] ProProof expiryUnixTs
         * @property {Uint8Array|null} [sig] ProProof sig
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a ProProof.
         * @memberof SessionProtos
         * @interface IProProof
         * @augments SessionProtos.ProProof.$Properties
         * @deprecated Use SessionProtos.ProProof.$Properties instead.
         */

        /**
         * Shape of a ProProof.
         * @typedef {SessionProtos.ProProof.$Properties} SessionProtos.ProProof.$Shape
         */

        /**
         * Constructs a new ProProof.
         * @memberof SessionProtos
         * @classdesc Represents a ProProof.
         * @constructor
         * @param {SessionProtos.ProProof.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const ProProof = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * ProProof revocationTag.
         * @member {Uint8Array} revocationTag
         * @memberof SessionProtos.ProProof
         * @instance
         */
        ProProof.prototype.revocationTag = $util.newBuffer([]);

        /**
         * ProProof rotatingPublicKey.
         * @member {Uint8Array} rotatingPublicKey
         * @memberof SessionProtos.ProProof
         * @instance
         */
        ProProof.prototype.rotatingPublicKey = $util.newBuffer([]);

        /**
         * ProProof expiryUnixTs.
         * @member {number} expiryUnixTs
         * @memberof SessionProtos.ProProof
         * @instance
         */
        ProProof.prototype.expiryUnixTs = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * ProProof sig.
         * @member {Uint8Array} sig
         * @memberof SessionProtos.ProProof
         * @instance
         */
        ProProof.prototype.sig = $util.newBuffer([]);

        /**
         * Creates a new ProProof instance using the specified properties.
         * @function create
         * @memberof SessionProtos.ProProof
         * @static
         * @param {SessionProtos.ProProof.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.ProProof} ProProof instance
         * @type {{
         *   (properties: SessionProtos.ProProof.$Shape): SessionProtos.ProProof & SessionProtos.ProProof.$Shape;
         *   (properties?: SessionProtos.ProProof.$Properties): SessionProtos.ProProof;
         * }}
         */
        ProProof.create = function(properties) {
            return new ProProof(properties);
        };

        /**
         * Encodes the specified ProProof message. Does not implicitly {@link SessionProtos.ProProof.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.ProProof
         * @static
         * @param {SessionProtos.ProProof.$Properties} message ProProof message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        ProProof.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.revocationTag != null && $Object.hasOwnProperty.call(message, "revocationTag"))
                writer.uint32(/* id 2, wireType 2 =*/18).bytes(message.revocationTag);
            if (message.rotatingPublicKey != null && $Object.hasOwnProperty.call(message, "rotatingPublicKey"))
                writer.uint32(/* id 3, wireType 2 =*/26).bytes(message.rotatingPublicKey);
            if (message.expiryUnixTs != null && $Object.hasOwnProperty.call(message, "expiryUnixTs"))
                writer.uint32(/* id 4, wireType 0 =*/32).uint64(message.expiryUnixTs);
            if (message.sig != null && $Object.hasOwnProperty.call(message, "sig"))
                writer.uint32(/* id 5, wireType 2 =*/42).bytes(message.sig);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a ProProof message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.ProProof
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.ProProof & SessionProtos.ProProof.$Shape} ProProof
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        ProProof.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.ProProof();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.revocationTag = reader.bytes();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.rotatingPublicKey = reader.bytes();
                        continue;
                    }
                case 4: {
                        if (wireType !== 0)
                            break;
                        message.expiryUnixTs = reader.uint64();
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        message.sig = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return ProProof;
    })();

    SessionProtos.ProMessage = (function() {

        /**
         * Properties of a ProMessage.
         * @typedef {Object} SessionProtos.ProMessage.$Properties
         * @property {SessionProtos.ProProof.$Properties|null} [proof] ProMessage proof
         * @property {number|null} [profileBitset] ProMessage profileBitset
         * @property {number|null} [msgBitset] ProMessage msgBitset
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a ProMessage.
         * @memberof SessionProtos
         * @interface IProMessage
         * @augments SessionProtos.ProMessage.$Properties
         * @deprecated Use SessionProtos.ProMessage.$Properties instead.
         */

        /**
         * Shape of a ProMessage.
         * @typedef {SessionProtos.ProMessage.$Properties} SessionProtos.ProMessage.$Shape
         */

        /**
         * Constructs a new ProMessage.
         * @memberof SessionProtos
         * @classdesc Represents a ProMessage.
         * @constructor
         * @param {SessionProtos.ProMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const ProMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * ProMessage proof.
         * @member {SessionProtos.ProProof.$Properties|null|undefined} proof
         * @memberof SessionProtos.ProMessage
         * @instance
         */
        ProMessage.prototype.proof = null;

        /**
         * ProMessage profileBitset.
         * @member {number} profileBitset
         * @memberof SessionProtos.ProMessage
         * @instance
         */
        ProMessage.prototype.profileBitset = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * ProMessage msgBitset.
         * @member {number} msgBitset
         * @memberof SessionProtos.ProMessage
         * @instance
         */
        ProMessage.prototype.msgBitset = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Creates a new ProMessage instance using the specified properties.
         * @function create
         * @memberof SessionProtos.ProMessage
         * @static
         * @param {SessionProtos.ProMessage.$Properties=} [properties] Properties to set
         * @returns {SessionProtos.ProMessage} ProMessage instance
         * @type {{
         *   (properties: SessionProtos.ProMessage.$Shape): SessionProtos.ProMessage & SessionProtos.ProMessage.$Shape;
         *   (properties?: SessionProtos.ProMessage.$Properties): SessionProtos.ProMessage;
         * }}
         */
        ProMessage.create = function(properties) {
            return new ProMessage(properties);
        };

        /**
         * Encodes the specified ProMessage message. Does not implicitly {@link SessionProtos.ProMessage.verify|verify} messages.
         * @function encode
         * @memberof SessionProtos.ProMessage
         * @static
         * @param {SessionProtos.ProMessage.$Properties} message ProMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        ProMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.proof != null && $Object.hasOwnProperty.call(message, "proof"))
                $root.SessionProtos.ProProof.encode(message.proof, writer.uint32(/* id 1, wireType 2 =*/10).fork(), _depth + 1).ldelim();
            if (message.profileBitset != null && $Object.hasOwnProperty.call(message, "profileBitset"))
                writer.uint32(/* id 2, wireType 0 =*/16).uint64(message.profileBitset);
            if (message.msgBitset != null && $Object.hasOwnProperty.call(message, "msgBitset"))
                writer.uint32(/* id 3, wireType 0 =*/24).uint64(message.msgBitset);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a ProMessage message from the specified reader or buffer.
         * @function decode
         * @memberof SessionProtos.ProMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {SessionProtos.ProMessage & SessionProtos.ProMessage.$Shape} ProMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        ProMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.SessionProtos.ProMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.proof = $root.SessionProtos.ProProof.decode(reader, reader.size(), $undefined, _depth + 1, message.proof);
                        continue;
                    }
                case 2: {
                        if (wireType !== 0)
                            break;
                        message.profileBitset = reader.uint64();
                        continue;
                    }
                case 3: {
                        if (wireType !== 0)
                            break;
                        message.msgBitset = reader.uint64();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return ProMessage;
    })();

    return SessionProtos;
})();

export const WebSocketProtos = $root.WebSocketProtos = (() => {

    /**
     * Namespace WebSocketProtos.
     * @exports WebSocketProtos
     * @namespace
     */
    const WebSocketProtos = {};

    WebSocketProtos.WebSocketRequestMessage = (function() {

        /**
         * Properties of a WebSocketRequestMessage.
         * @typedef {Object} WebSocketProtos.WebSocketRequestMessage.$Properties
         * @property {string|null} [verb] WebSocketRequestMessage verb
         * @property {string|null} [path] WebSocketRequestMessage path
         * @property {Uint8Array|null} [body] WebSocketRequestMessage body
         * @property {Array.<string>|null} [headers] WebSocketRequestMessage headers
         * @property {number|null} [requestId] WebSocketRequestMessage requestId
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a WebSocketRequestMessage.
         * @memberof WebSocketProtos
         * @interface IWebSocketRequestMessage
         * @augments WebSocketProtos.WebSocketRequestMessage.$Properties
         * @deprecated Use WebSocketProtos.WebSocketRequestMessage.$Properties instead.
         */

        /**
         * Shape of a WebSocketRequestMessage.
         * @typedef {WebSocketProtos.WebSocketRequestMessage.$Properties} WebSocketProtos.WebSocketRequestMessage.$Shape
         */

        /**
         * Constructs a new WebSocketRequestMessage.
         * @memberof WebSocketProtos
         * @classdesc Represents a WebSocketRequestMessage.
         * @constructor
         * @param {WebSocketProtos.WebSocketRequestMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const WebSocketRequestMessage = function (properties) {
            this.headers = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * WebSocketRequestMessage verb.
         * @member {string} verb
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @instance
         */
        WebSocketRequestMessage.prototype.verb = "";

        /**
         * WebSocketRequestMessage path.
         * @member {string} path
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @instance
         */
        WebSocketRequestMessage.prototype.path = "";

        /**
         * WebSocketRequestMessage body.
         * @member {Uint8Array} body
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @instance
         */
        WebSocketRequestMessage.prototype.body = $util.newBuffer([]);

        /**
         * WebSocketRequestMessage headers.
         * @member {Array.<string>} headers
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @instance
         */
        WebSocketRequestMessage.prototype.headers = $util.emptyArray;

        /**
         * WebSocketRequestMessage requestId.
         * @member {number} requestId
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @instance
         */
        WebSocketRequestMessage.prototype.requestId = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * Creates a new WebSocketRequestMessage instance using the specified properties.
         * @function create
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @static
         * @param {WebSocketProtos.WebSocketRequestMessage.$Properties=} [properties] Properties to set
         * @returns {WebSocketProtos.WebSocketRequestMessage} WebSocketRequestMessage instance
         * @type {{
         *   (properties: WebSocketProtos.WebSocketRequestMessage.$Shape): WebSocketProtos.WebSocketRequestMessage & WebSocketProtos.WebSocketRequestMessage.$Shape;
         *   (properties?: WebSocketProtos.WebSocketRequestMessage.$Properties): WebSocketProtos.WebSocketRequestMessage;
         * }}
         */
        WebSocketRequestMessage.create = function(properties) {
            return new WebSocketRequestMessage(properties);
        };

        /**
         * Encodes the specified WebSocketRequestMessage message. Does not implicitly {@link WebSocketProtos.WebSocketRequestMessage.verify|verify} messages.
         * @function encode
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @static
         * @param {WebSocketProtos.WebSocketRequestMessage.$Properties} message WebSocketRequestMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        WebSocketRequestMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.verb != null && $Object.hasOwnProperty.call(message, "verb"))
                writer.uint32(/* id 1, wireType 2 =*/10).string(message.verb);
            if (message.path != null && $Object.hasOwnProperty.call(message, "path"))
                writer.uint32(/* id 2, wireType 2 =*/18).string(message.path);
            if (message.body != null && $Object.hasOwnProperty.call(message, "body"))
                writer.uint32(/* id 3, wireType 2 =*/26).bytes(message.body);
            if (message.requestId != null && $Object.hasOwnProperty.call(message, "requestId"))
                writer.uint32(/* id 4, wireType 0 =*/32).uint64(message.requestId);
            if (message.headers != null && message.headers.length)
                for (let i = 0; i < message.headers.length; ++i)
                    writer.uint32(/* id 5, wireType 2 =*/42).string(message.headers[i]);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a WebSocketRequestMessage message from the specified reader or buffer.
         * @function decode
         * @memberof WebSocketProtos.WebSocketRequestMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {WebSocketProtos.WebSocketRequestMessage & WebSocketProtos.WebSocketRequestMessage.$Shape} WebSocketRequestMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        WebSocketRequestMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.WebSocketProtos.WebSocketRequestMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 2)
                            break;
                        message.verb = reader.string();
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.path = reader.string();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.body = reader.bytes();
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        if (!(message.headers && message.headers.length))
                            message.headers = [];
                        message.headers.push(reader.string());
                        continue;
                    }
                case 4: {
                        if (wireType !== 0)
                            break;
                        message.requestId = reader.uint64();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return WebSocketRequestMessage;
    })();

    WebSocketProtos.WebSocketResponseMessage = (function() {

        /**
         * Properties of a WebSocketResponseMessage.
         * @typedef {Object} WebSocketProtos.WebSocketResponseMessage.$Properties
         * @property {number|null} [requestId] WebSocketResponseMessage requestId
         * @property {number|null} [status] WebSocketResponseMessage status
         * @property {string|null} [message] WebSocketResponseMessage message
         * @property {Array.<string>|null} [headers] WebSocketResponseMessage headers
         * @property {Uint8Array|null} [body] WebSocketResponseMessage body
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a WebSocketResponseMessage.
         * @memberof WebSocketProtos
         * @interface IWebSocketResponseMessage
         * @augments WebSocketProtos.WebSocketResponseMessage.$Properties
         * @deprecated Use WebSocketProtos.WebSocketResponseMessage.$Properties instead.
         */

        /**
         * Shape of a WebSocketResponseMessage.
         * @typedef {WebSocketProtos.WebSocketResponseMessage.$Properties} WebSocketProtos.WebSocketResponseMessage.$Shape
         */

        /**
         * Constructs a new WebSocketResponseMessage.
         * @memberof WebSocketProtos
         * @classdesc Represents a WebSocketResponseMessage.
         * @constructor
         * @param {WebSocketProtos.WebSocketResponseMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const WebSocketResponseMessage = function (properties) {
            this.headers = [];
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * WebSocketResponseMessage requestId.
         * @member {number} requestId
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @instance
         */
        WebSocketResponseMessage.prototype.requestId = $util.Long ? $util.Long.fromBits(0,0,true) : 0;

        /**
         * WebSocketResponseMessage status.
         * @member {number} status
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @instance
         */
        WebSocketResponseMessage.prototype.status = 0;

        /**
         * WebSocketResponseMessage message.
         * @member {string} message
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @instance
         */
        WebSocketResponseMessage.prototype.message = "";

        /**
         * WebSocketResponseMessage headers.
         * @member {Array.<string>} headers
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @instance
         */
        WebSocketResponseMessage.prototype.headers = $util.emptyArray;

        /**
         * WebSocketResponseMessage body.
         * @member {Uint8Array} body
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @instance
         */
        WebSocketResponseMessage.prototype.body = $util.newBuffer([]);

        /**
         * Creates a new WebSocketResponseMessage instance using the specified properties.
         * @function create
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @static
         * @param {WebSocketProtos.WebSocketResponseMessage.$Properties=} [properties] Properties to set
         * @returns {WebSocketProtos.WebSocketResponseMessage} WebSocketResponseMessage instance
         * @type {{
         *   (properties: WebSocketProtos.WebSocketResponseMessage.$Shape): WebSocketProtos.WebSocketResponseMessage & WebSocketProtos.WebSocketResponseMessage.$Shape;
         *   (properties?: WebSocketProtos.WebSocketResponseMessage.$Properties): WebSocketProtos.WebSocketResponseMessage;
         * }}
         */
        WebSocketResponseMessage.create = function(properties) {
            return new WebSocketResponseMessage(properties);
        };

        /**
         * Encodes the specified WebSocketResponseMessage message. Does not implicitly {@link WebSocketProtos.WebSocketResponseMessage.verify|verify} messages.
         * @function encode
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @static
         * @param {WebSocketProtos.WebSocketResponseMessage.$Properties} message WebSocketResponseMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        WebSocketResponseMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.requestId != null && $Object.hasOwnProperty.call(message, "requestId"))
                writer.uint32(/* id 1, wireType 0 =*/8).uint64(message.requestId);
            if (message.status != null && $Object.hasOwnProperty.call(message, "status"))
                writer.uint32(/* id 2, wireType 0 =*/16).uint32(message.status);
            if (message.message != null && $Object.hasOwnProperty.call(message, "message"))
                writer.uint32(/* id 3, wireType 2 =*/26).string(message.message);
            if (message.body != null && $Object.hasOwnProperty.call(message, "body"))
                writer.uint32(/* id 4, wireType 2 =*/34).bytes(message.body);
            if (message.headers != null && message.headers.length)
                for (let i = 0; i < message.headers.length; ++i)
                    writer.uint32(/* id 5, wireType 2 =*/42).string(message.headers[i]);
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a WebSocketResponseMessage message from the specified reader or buffer.
         * @function decode
         * @memberof WebSocketProtos.WebSocketResponseMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {WebSocketProtos.WebSocketResponseMessage & WebSocketProtos.WebSocketResponseMessage.$Shape} WebSocketResponseMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        WebSocketResponseMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.WebSocketProtos.WebSocketResponseMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        message.requestId = reader.uint64();
                        continue;
                    }
                case 2: {
                        if (wireType !== 0)
                            break;
                        message.status = reader.uint32();
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.message = reader.string();
                        continue;
                    }
                case 5: {
                        if (wireType !== 2)
                            break;
                        if (!(message.headers && message.headers.length))
                            message.headers = [];
                        message.headers.push(reader.string());
                        continue;
                    }
                case 4: {
                        if (wireType !== 2)
                            break;
                        message.body = reader.bytes();
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        return WebSocketResponseMessage;
    })();

    WebSocketProtos.WebSocketMessage = (function() {

        /**
         * Properties of a WebSocketMessage.
         * @typedef {Object} WebSocketProtos.WebSocketMessage.$Properties
         * @property {WebSocketProtos.WebSocketMessage.Type|null} [type] WebSocketMessage type
         * @property {WebSocketProtos.WebSocketRequestMessage.$Properties|null} [request] WebSocketMessage request
         * @property {WebSocketProtos.WebSocketResponseMessage.$Properties|null} [response] WebSocketMessage response
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */

        /**
         * Properties of a WebSocketMessage.
         * @memberof WebSocketProtos
         * @interface IWebSocketMessage
         * @augments WebSocketProtos.WebSocketMessage.$Properties
         * @deprecated Use WebSocketProtos.WebSocketMessage.$Properties instead.
         */

        /**
         * Shape of a WebSocketMessage.
         * @typedef {WebSocketProtos.WebSocketMessage.$Properties} WebSocketProtos.WebSocketMessage.$Shape
         */

        /**
         * Constructs a new WebSocketMessage.
         * @memberof WebSocketProtos
         * @classdesc Represents a WebSocketMessage.
         * @constructor
         * @param {WebSocketProtos.WebSocketMessage.$Properties=} [properties] Properties to set
         * @property {Array.<Uint8Array>} [$unknowns] Unknown fields preserved while decoding when enabled
         */
        const WebSocketMessage = function (properties) {
            if (properties)
                for (let keys = $Object.keys(properties), i = 0; i < keys.length; ++i)
                    if (properties[keys[i]] != null && keys[i] !== "__proto__")
                        this[keys[i]] = properties[keys[i]];
        };

        /**
         * WebSocketMessage type.
         * @member {WebSocketProtos.WebSocketMessage.Type} type
         * @memberof WebSocketProtos.WebSocketMessage
         * @instance
         */
        WebSocketMessage.prototype.type = 0;

        /**
         * WebSocketMessage request.
         * @member {WebSocketProtos.WebSocketRequestMessage.$Properties|null|undefined} request
         * @memberof WebSocketProtos.WebSocketMessage
         * @instance
         */
        WebSocketMessage.prototype.request = null;

        /**
         * WebSocketMessage response.
         * @member {WebSocketProtos.WebSocketResponseMessage.$Properties|null|undefined} response
         * @memberof WebSocketProtos.WebSocketMessage
         * @instance
         */
        WebSocketMessage.prototype.response = null;

        /**
         * Creates a new WebSocketMessage instance using the specified properties.
         * @function create
         * @memberof WebSocketProtos.WebSocketMessage
         * @static
         * @param {WebSocketProtos.WebSocketMessage.$Properties=} [properties] Properties to set
         * @returns {WebSocketProtos.WebSocketMessage} WebSocketMessage instance
         * @type {{
         *   (properties: WebSocketProtos.WebSocketMessage.$Shape): WebSocketProtos.WebSocketMessage & WebSocketProtos.WebSocketMessage.$Shape;
         *   (properties?: WebSocketProtos.WebSocketMessage.$Properties): WebSocketProtos.WebSocketMessage;
         * }}
         */
        WebSocketMessage.create = function(properties) {
            return new WebSocketMessage(properties);
        };

        /**
         * Encodes the specified WebSocketMessage message. Does not implicitly {@link WebSocketProtos.WebSocketMessage.verify|verify} messages.
         * @function encode
         * @memberof WebSocketProtos.WebSocketMessage
         * @static
         * @param {WebSocketProtos.WebSocketMessage.$Properties} message WebSocketMessage message or plain object to encode
         * @param {$protobuf.Writer} [writer] Writer to encode to
         * @returns {$protobuf.Writer} Writer
         */
        WebSocketMessage.encode = function (message, writer, _depth) {
            if (!writer)
                writer = $Writer.create();
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $util.recursionLimit)
                throw $Error("max depth exceeded");
            if (message.type != null && $Object.hasOwnProperty.call(message, "type"))
                writer.uint32(/* id 1, wireType 0 =*/8).int32(message.type);
            if (message.request != null && $Object.hasOwnProperty.call(message, "request"))
                $root.WebSocketProtos.WebSocketRequestMessage.encode(message.request, writer.uint32(/* id 2, wireType 2 =*/18).fork(), _depth + 1).ldelim();
            if (message.response != null && $Object.hasOwnProperty.call(message, "response"))
                $root.WebSocketProtos.WebSocketResponseMessage.encode(message.response, writer.uint32(/* id 3, wireType 2 =*/26).fork(), _depth + 1).ldelim();
            if (message.$unknowns != null && $Object.hasOwnProperty.call(message, "$unknowns"))
                for (let i = 0; i < message.$unknowns.length; ++i)
                    writer.raw(message.$unknowns[i]);
            return writer;
        };

        /**
         * Decodes a WebSocketMessage message from the specified reader or buffer.
         * @function decode
         * @memberof WebSocketProtos.WebSocketMessage
         * @static
         * @param {$protobuf.Reader|Uint8Array} reader Reader or buffer to decode from
         * @param {number} [length] Message length if known beforehand
         * @returns {WebSocketProtos.WebSocketMessage & WebSocketProtos.WebSocketMessage.$Shape} WebSocketMessage
         * @throws {Error} If the payload is not a reader or valid buffer
         * @throws {$protobuf.util.ProtocolError} If required fields are missing
         */
        WebSocketMessage.decode = function (reader, length, _end, _depth, _target) {
            if (!(reader instanceof $Reader))
                reader = $Reader.create(reader);
            if (_depth === $undefined)
                _depth = 0;
            if (_depth > $Reader.recursionLimit)
                throw $Error("max depth exceeded");
            let end, message, value;
            if (length === $undefined)
                end = reader.len;
            else {
                end = reader.pos + length;
                if (end > reader.len)
                    throw $RangeError("index out of range");
                length = reader.len;
                reader.len = end;
            }
            message = _target || new $root.WebSocketProtos.WebSocketMessage();
            while (reader.pos < end) {
                let start = reader.pos;
                let tag = reader.tag();
                if (tag === _end) {
                    _end = $undefined;
                    break;
                }
                let wireType = tag & 7;
                switch (tag >>>= 3) {
                case 1: {
                        if (wireType !== 0)
                            break;
                        value = reader.int32();
                        if ($root.WebSocketProtos.WebSocketMessage.Type[value] !== $undefined)
                            message.type = value;
                        else if (!reader.discardUnknown) {
                            $util.makeProp(message, "$unknowns", false);
                            (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                        }
                        continue;
                    }
                case 2: {
                        if (wireType !== 2)
                            break;
                        message.request = $root.WebSocketProtos.WebSocketRequestMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.request);
                        continue;
                    }
                case 3: {
                        if (wireType !== 2)
                            break;
                        message.response = $root.WebSocketProtos.WebSocketResponseMessage.decode(reader, reader.size(), $undefined, _depth + 1, message.response);
                        continue;
                    }
                }
                reader.skipType(wireType, _depth, tag);
                if (!reader.discardUnknown) {
                    $util.makeProp(message, "$unknowns", false);
                    (message.$unknowns || (message.$unknowns = [])).push(reader.raw(start, reader.pos));
                }
            }
            if (length !== $undefined) {
                if (reader.pos !== end)
                    throw $RangeError("index out of range");
                reader.len = length;
            }
            if (_end !== $undefined)
                throw $Error("missing end group");
            return message;
        };

        /**
         * Type enum.
         * @name WebSocketProtos.WebSocketMessage.Type
         * @enum {number}
         * @property {number} UNKNOWN=0 UNKNOWN value
         * @property {number} REQUEST=1 REQUEST value
         * @property {number} RESPONSE=2 RESPONSE value
         */
        WebSocketMessage.Type = (function() {
            const valuesById = $Object.create(null), values = $Object.create(valuesById);
            values[valuesById[0] = "UNKNOWN"] = 0;
            values[valuesById[1] = "REQUEST"] = 1;
            values[valuesById[2] = "RESPONSE"] = 2;
            return values;
        })();

        return WebSocketMessage;
    })();

    return WebSocketProtos;
})();

export {
  $root as default
};
