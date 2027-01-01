# 方寸山河 · TerraSlice 15

## 人物造型

本作人物使用 [MakeHuman Community 的 MPFB 核心素材](https://github.com/makehumancommunity/mpfb2/tree/113dd36d0fc07068651ce4a9b12e9afd437e0f8e/src/mpfb/data)。基础拓扑、体形目标、关节位置和权重属于其 [CC0 1.0 核心数据](https://github.com/makehumancommunity/mpfb2/blob/113dd36d0fc07068651ce4a9b12e9afd437e0f8e/LICENSE.md#c-the-license-for-the-bundled-assets)。素材在本工程中重新拟合为运动服、体型变化、手指姿态和弱五官头型，使用自有 Rust 运行时。未打包 MPFB 插件或插件源码。

## 动作来源与修改

**The 100STYLE Dataset - Ian Mason**  
Ian Mason, Sebastian Starke and Taku Komura, [100STYLE v1](https://zenodo.org/records/8127870), [dataset and sample video](https://www.ianxmason.com/100style/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected Neutral_FW, Neutral_FR and Neutral_ID at 60 Hz, trimmed the performances, aligned gait cycles and blended and retargeted joint trajectories. The same attribution applies to the derived animation data.

**Carnegie Mellon University Motion Capture Database**  
The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

[CMU motion capture data](https://mocap.cs.cmu.edu/) · [BVH conversion notes and terms](https://github.com/una-dinosauria/cmu-mocap/blob/master/READMEFIRST.txt) · [BVH mirror](https://github.com/una-dinosauria/cmu-mocap/tree/master/data). 120 Hz BVH conversion by Bruce Hahne. Walk inputs 07_01–03 and 08_01–03. Running inputs 09_01–06 and 09_08.

游戏从真人动捕提取站姿、走、跑的节奏和方向，按脚落地事件归一化，压缩为周期曲线。体型、速度、坡度、双脚接地、握杖和踏板由实时约束共同决定。骑行、转向与滑行姿态采用根据车辆运动计算的 IK。原始数据和处理记录保留在开发工程，运行时无需访问动捕网站。数据提供方未为本游戏背书。

## 地图和数据边界

道路、地表和建筑数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，开放数据许可 [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。区域摘取源自 [Geofabrik](https://download.geofabrik.de/asia/china.html) 广东与香港数据。程序对源数据去重、选择道路、提取属性、投影、聚合及压缩。独立的派生数据文件同样按 ODbL 1.0 提供，可下载 [道路数据](places.z) 及 [周边分类](district.z)。桌面开发工程对应 assets/places.z、assets/district.z，转换脚本见 data/places.py、data/border.py、data/neighbourhood.py。

点选匹配到的道路可通过 OSM 编号查看原始要素。地图线形经平滑处理。距离很短、断头或弯折过急的路段会接续一段程序生成的路。商铺及招牌、车流、植被、座椅和骑行设施是按场景规则生成的游戏内容。周边分类只表示附近存在的要素类型。切换横断面属于同址设计预览，不能据此判断真实道路是否允许骑行或步行。

### 开放数据二进制说明

- 两个文件均为 zlib 压缩，解压后多字节整数按小端序排列。原点为 22.530318°N、114.023895°E，平面坐标 X 向东、Z 向南。
- TSP2 文件在 4 字节魔数后是两个 u32，依次为名称数和道路数。名称表为单字节长度加 UTF-8。每条记录含 OSM way ID u64、名称索引 u16、标志 u16、道路类别 u8、车道数 u8、标宽 u8（分米）、表面类别 u8、点数 u16。顶点按四分之一米存储。将每条路前一点初始化为 (0,0)，交替读取 X/Z 的 zigzag LEB128 有符号差值。
- 类别 0–11 依次是 primary、secondary、tertiary、unclassified、residential、living_street、service、track、cycleway、path、footway、pedestrian。表面 0–5 依次为缺失、沥青等、砖石等、木板、砾石、土路。标志位从低到高依次为单行、桥、左骑行设施、右骑行设施、允许骑行、限制骑行、允许步行、限制步行、左人行道、右人行道、分隔、照明、左行、匝道、自行车优先、车辆受限。
- TND1 文件在 4 字节魔数后是两个 i16 原点、两个 u16 尺寸和一个 u16 网格间隔。行优先，每格一字节。低 3 位表示未分类、住宅、商铺、商务机构、工业、公园、林地。第 3、4、5、6 位分别表示公交、休憩、文化设施邻近及左行区域。

## 试玩路书与场景说明

本页收录的是编辑精选的游玩路线，长度按投影后水平距离计算。轨迹、航点与高程并不代表实时交通、开放或许可情况。部分路线来自开放地图选段，部分站名和分段点由游戏添加。路线两端为了衔接跟随镜头增加少量铺装，不计入里程。

- [深圳山海大环线](ride-full.gpx) 为 BRouter 规划的中洲湾至深圳湾骑行路书。沿轨迹截取 [小三洲](ride-sanzhou.gpx)、[大沙河](ride-dasha.gpx)、[西丽湖](ride-xili.gpx)、[淘金山](ride-taojin.gpx)。在衍生短线中插补缺失的终点高度。
- [深圳湾滨海步道](ride-bay.gpx) 沿 [OSM 关系 18220656](https://www.openstreetmap.org/relation/18220656) 整理。参阅 [深圳湾绿道](https://cgj.sz.gov.cn/xsmh/gysz/szld/content/post_10701026.html)。
- [吐露港单车径](ride-tolo.gpx) 为香港海滨 2.37 公里的其中一段。参阅 [香港地区景点介绍](https://www.gohk.gov.hk/tc/spots/spot_detail.php?spot=Tolo+Harbour+Cycling+Track)。
- [新娘潭路山路骑行](ride-bride.gpx) 连接大美督和乌蛟腾路口，按 [新娘潭路](https://www.openstreetmap.org/way/135269237) 等八段路网拼接。双白线、左行车辆、护栏和弯道牌按游戏规则布置。汽车与单车共用山路。参阅 [Fitz 骑行记录](https://fitz.hk/sports/cycling/chris-hkdiary%E5%96%AE%E8%BB%8Avlog-%E9%A6%99%E6%B8%AF%E5%96%AE%E8%BB%8A%E8%81%96%E5%9C%B0%E7%AF%87-%E6%96%B0%E5%A8%98%E6%BD%AD%E8%B7%AF/)。
- [新娘潭山径徒步](ride-falls.gpx) 依据 [自然教育径 OSM 关系 7858185](https://www.openstreetmap.org/relation/7858185) 的步径重排拼接。瀑布位置参考 [节点 2162562618](https://www.openstreetmap.org/node/2162562618)。桥、岩壁、山径、植被和水流是程序化场景。参阅 [香港郊野乐行](https://www.hiking.gov.hk/trail/info/id/T2lic3MxTlFSUnVjZUQ2dGxOb25iQT09)。
- [乌蛟腾郊游径](ride-wukau.gpx) 按 [OSM 关系 4119835](https://www.openstreetmap.org/relation/4119835) 整理。
- [船湾淡水湖主坝](ride-dam.gpx) 取 [OSM 682068776](https://www.openstreetmap.org/way/682068776) 的堤顶路段。[水库工程资料](https://industrialhistoryhk.org/hong-kong-water-supply-plover-cover-part-3-reservoir-construction/) 提供坝顶标高 15.8 米。湖面标高在游戏中设为 11.65 米，不代表实际水位。香港北部四条路书共用区域地形数据。
- [龙脊](ride-dragon.gpx) 根据 [港岛径第八段 OSM 关系 11814648](https://www.openstreetmap.org/relation/11814648) 整理。参阅 [香港郊野乐行](https://www.hiking.gov.hk/trail/info/id/UWgvZytZSlRrcnBJSU5DWVZUa2pyUT09/map_type/1)。
- 轨迹几何 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。高程采用 [Mapzen / AWS Terrarium Elevation Tiles](https://registry.opendata.aws/terrain-tiles/) 经双线性重采样和滤波。公开的 [吐露港高程](ride-tolo.bin) 与 [龙脊高程](ride-dragon.bin) 使用 TGP1 文件头及小端 u32 数量，随后是每个瓦片的 z、x、y、PNG 长度四个 u32 和 PNG 字节。
- [地标数据](spots.z) 来自同一批 OSM 提取，按建筑、商铺、公园等分类。街景、建筑外形、植被、沿路设施和人物为游戏演绎。

## 字体与参考

路牌轮廓取自 Noto Sans SC。字体使用 [SIL Open Font License](https://github.com/google/fonts/blob/main/ofl/notosanssc/OFL.txt)。游戏在运行时直接绘制矢量三角面。

设计观察参考包括 [环西丽湖绿道](https://www.szns.gov.cn/mlns/stns/lc/ldbd/content/post_12599272.html)、[华强北步行街](https://www.sznews.com/news/content/2021-10/25/content_24678288.htm) 和 [深南路非机动车道](https://www.sznews.com/news/content/2021-01/09/content_23876931_0.htm)。游戏的路面、树木和店面均由程序绘制，未使用这些照片作为贴图。
