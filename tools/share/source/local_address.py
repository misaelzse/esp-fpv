"""The address of this computer in the local network."""
import ipaddress
import socket

ANYWHERE = ("192.0.2.1", 9)      # reserved for examples: nothing answers there


def find():
    """None without a local network. The address of a public network is of no use to a phone nearby."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(ANYWHERE)      # only chooses the way there, sends nothing
        except OSError:
            return None
        address = probe.getsockname()[0]
    return address if is_local(address) else None


def is_local(address):
    try:
        value = ipaddress.IPv4Address(address)
    except ValueError:
        return False
    return value.is_private and not value.is_link_local and not value.is_unspecified


def is_own(address):
    """Whether this computer has the address now."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        try:
            probe.bind((address, 0))
        except OSError:
            return False
    return True
