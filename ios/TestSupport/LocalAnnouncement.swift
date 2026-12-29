import dnssd
import Foundation

/// Announces a source by its name, as docs/shared-pictures.md describes it, but only to programs on this computer.
final class LocalAnnouncement {
    private static let onlyThisComputer = UInt32.max
    private static let host = "esp-fpv-test.local."

    private var records: DNSServiceRef?
    private var service: DNSServiceRef?

    init(name: String, port: Int) {
        var record: DNSRecordRef?
        let address: [UInt8] = [127, 0, 0, 1], text = Array("version=1".utf8)
        DNSServiceCreateConnection(&records)
        DNSServiceSetDispatchQueue(records, .main)
        DNSServiceRegisterRecord(records, &record, DNSServiceFlags(kDNSServiceFlagsUnique), Self.onlyThisComputer, Self.host,
                                 UInt16(kDNSServiceType_A), UInt16(kDNSServiceClass_IN), UInt16(address.count), address, 60,
                                 { _, _, _, _, _ in }, nil)
        let entry = [UInt8(text.count)] + text
        DNSServiceRegister(&service, 0, Self.onlyThisComputer, name, "_esp-fpv._tcp", "local", Self.host,
                           UInt16(port).bigEndian, UInt16(entry.count), entry, nil, nil)
    }

    deinit {
        DNSServiceRefDeallocate(service)
        DNSServiceRefDeallocate(records)
    }
}
