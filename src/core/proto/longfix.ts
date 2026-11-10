// Must be evaluated before ./compiled.js: makes protobufjs decode/encode 64-bit integers as plain JS
// numbers (timestamps fit comfortably in 2^53) instead of Long objects, so that default values of
// absent fields are the falsy number 0.
import $protobuf from 'protobufjs/minimal.js';

($protobuf.util as { Long: unknown }).Long = null;
$protobuf.configure();
