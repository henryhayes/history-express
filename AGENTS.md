# INTAVERGE History Express

**INTAVERGE History Express** is a lightweight browser based device (radio) and talkgroup reporting app for SMC Gateway (also known as INTAVERGE INTAconnect).

There is a plan to build parts of the functionality of this app into **INTAVERGE Dispatch Express**, however it must be noted that this app is designed to be a stand alone app for users of SMC Gateway to get rich reports about their devices (radios) and talkgroup usage.

## Devices

We "label" devices Radios.

## Device / Talkgroup "Groups"

Confusingly, devices/radios and talkgroups can belong to a device group `GET /api/groups` and therefore these should also be included with any reports. Device/talkgroup groups are defined in SMC Gateway app when creating/updating a user. Then a device can be assigned to a single group. This then creates a sort of ACL. If a user has one or more device groups, they can then only see the devices and talkgroups which have also been assigned that group. Users with no device group can see all devices. Users with admin role can also see all devices.

**INTAVERGE Dispatch Express** extends this and gives device groups human readable labels.

## Talkgroups


